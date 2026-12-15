import type { Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import {
  FAMILY_NAME,
  ORIGIN,
  printSetupLink,
  saveFirstAdmin,
  withFirstAdmin,
  type FirstAdmin,
} from "./support/instance.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { familyHeader, goTo } from "./support/navigation.ts";
import {
  enterCode,
  expectQrCode,
  readSetupKey,
  saveRecoveryCodes,
} from "./support/second-factor.ts";
import { nextTotpCode } from "./support/totp.ts";

/** Signs the member out from their avatar menu. */
async function signOut(page: Page, displayName: string): Promise<void> {
  await page.getByRole("button", { name: `Konto: ${displayName}` }).click();
  await page.getByRole("menuitem", { name: "Wyloguj się" }).click();
}

// The instance's first admin can be made only once, so this journey runs once, before all the
// others (the `journey` project in playwright.config.ts), and keeps the admin's credentials, their
// authenticator app's setup key and their recovery codes for them.
test("the first admin sets up the instance, adds a Child, who signs in and out on their own", async ({
  browser,
  page,
}) => {
  await test.step("every page leads to set-up until an admin exists", async () => {
    await page.goto("/members");
    await expect(page).toHaveURL(`${ORIGIN}/setup`);
    await expect(
      page.getByRole("heading", { name: "Otwórz swój link konfiguracyjny" }),
    ).toBeVisible();
    await expectTouchFriendly(page);
  });

  const setupLink = printSetupLink();
  expect(setupLink).toMatch(/^http:\/\/localhost:8471\/setup#[\w-]{43}$/);

  const credentials = { username: "mama", password: "przepis-na-pierogi-babci" };
  let admin: FirstAdmin | undefined;
  await test.step("the first admin sets up their account, an authenticator app and the family from the link", async () => {
    await page.goto(setupLink);
    await expect(page.getByRole("heading", { name: "Skonfiguruj NotHomeAlone" })).toBeVisible();
    // The token is read, then cleared from the address, so it isn't left in the history.
    await expect(page).toHaveURL(`${ORIGIN}/setup`);
    await expect(page.getByText("Krok 1 z 3 · Twoje konto")).toBeVisible();
    await expectTouchFriendly(page);
    await page.getByLabel("Nazwa użytkownika").fill(credentials.username);
    await page.getByLabel("Nazwa wyświetlana").fill("Mama");
    await page.getByLabel("Hasło", { exact: true }).fill(credentials.password);
    await page.getByRole("button", { name: "Dalej" }).click();

    // An admin proves each sign-in with an authenticator app, so set-up adds one first.
    await expect(
      page.getByRole("heading", { name: "Dodaj aplikację uwierzytelniającą" }),
    ).toBeVisible();
    await expect(page.getByText("Krok 2 z 3 · Twój drugi krok")).toBeVisible();
    await expectQrCode(page);
    await expect(page.getByRole("button", { name: "Kopiuj klucz konfiguracji" })).toBeVisible();
    await expectTouchFriendly(page);
    const setupKey = await readSetupKey(page);
    // A wrong code is said on this step, before the family's.
    await enterCode(page, "Kod z aplikacji", "000000");
    await page.getByRole("button", { name: "Dalej" }).click();
    await expect(page.getByText(/^Ten kod jest nieprawidłowy\./)).toBeVisible();
    const { code, step } = await nextTotpCode(setupKey, null);
    await enterCode(page, "Kod z aplikacji", code);
    await page.getByRole("button", { name: "Dalej" }).click();

    await expect(page.getByRole("heading", { name: "Twoja rodzina" })).toBeVisible();
    await expect(page.getByText("Krok 3 z 3 · Twoja rodzina")).toBeVisible();
    await expectTouchFriendly(page);
    // The server's own zone is offered; the run environment's is whatever its host's is.
    await expect(page.getByLabel("Strefa czasowa")).not.toHaveValue("");
    await page.getByLabel("Nazwa rodziny").fill(FAMILY_NAME);
    await page.getByRole("button", { name: "Załóż konto" }).click();

    // The recovery codes are shown once, and the admin goes on only once they say they saved them.
    await expect(page.getByRole("heading", { name: "Kody odzyskiwania" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Kopiuj kody" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Pobierz jako plik tekstowy" })).toBeVisible();
    await expectTouchFriendly(page);
    const recoveryCodes = await saveRecoveryCodes(page, "Dalej");
    await expect(page.getByRole("button", { name: "Konto: Mama" })).toBeVisible();
    await expect(familyHeader(page)).toContainText(FAMILY_NAME);
    admin = { ...credentials, setupKey, recoveryCodes, lastUsedStep: step };
  });
  if (admin === undefined) throw new Error("Set-up made no admin");
  saveFirstAdmin(admin);

  await test.step("the admin signs out and in again, with a code from their app", async () => {
    await signOut(page, "Mama");
    await expect(page.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
    await page.getByLabel("Nazwa użytkownika").fill(credentials.username);
    await page.getByLabel("Hasło", { exact: true }).fill(credentials.password);
    await page.getByRole("button", { name: "Zaloguj się", exact: true }).click();

    await expect(page.getByRole("heading", { name: "Wpisz kod" })).toBeVisible();
    await expectTouchFriendly(page);
    await withFirstAdmin(async (kept) => {
      const { code, step } = await nextTotpCode(kept.setupKey, kept.lastUsedStep);
      await enterCode(page, "Kod uwierzytelniający", code);
      await page.getByRole("button", { name: "Sprawdź" }).click();
      await expect(page.getByRole("button", { name: "Konto: Mama" })).toBeVisible();
      return { admin: { ...kept, lastUsedStep: step }, result: undefined };
    });
  });

  await test.step("the set-up link works once, and no other is printed", async () => {
    const stranger = await browser.newContext();
    const strangerPage = await stranger.newPage();
    await strangerPage.goto(setupLink);
    await expect(
      strangerPage.getByRole("heading", { name: "Ten link konfiguracyjny nie działa" }),
    ).toBeVisible();
    await expectTouchFriendly(strangerPage);
    await stranger.close();
    expect(() => printSetupLink()).toThrow(/admin/i);
  });

  let childLink = "";
  await test.step("the admin adds a Child", async () => {
    await goTo(page, "Osoby");
    await expect(page.getByRole("heading", { level: 1, name: "Osoby" })).toBeVisible();
    await expectTouchFriendly(page);
    await page.getByRole("button", { name: "Dodaj osobę", exact: true }).first().click();
    const dialog = page.getByRole("dialog", { name: "Dodaj osobę" });
    // An admin chooses how the person joins; from the Members tab, an account is made to begin with.
    await expect(dialog.getByRole("radio", { name: /^Utwórz konto/ })).toBeChecked();
    await dialog.getByLabel("Nazwa użytkownika").fill("ola");
    await dialog.getByLabel("Nazwa wyświetlana").fill("Ola");
    await dialog
      .getByRole("radiogroup", { name: "Rola" })
      .getByRole("radio", { name: "Dziecko" })
      .click();
    await expectTouchFriendly(page);
    await dialog.getByRole("button", { name: "Dodaj osobę" }).click();
    const linkDialog = page.getByRole("dialog", { name: "Link konfiguracyjny dla: Ola" });
    const link = linkDialog.getByRole("textbox");
    await expect(link).toHaveText(new RegExp(`^${ORIGIN}/setup#`));
    childLink = (await link.textContent()) ?? "";
    await expectTouchFriendly(page);
    await linkDialog.getByRole("button", { name: "Gotowe" }).click();
    await expect(linkDialog).toBeHidden();
    await expect(
      page.getByRole("list", { name: "Osoby" }).getByRole("listitem").filter({ hasText: "Ola" }),
    ).toContainText("Dziecko");
    await expectTouchFriendly(page);
  });

  await test.step("the Child sets a password in their own browser, then signs out and in", async () => {
    const childContext = await browser.newContext();
    const child = await childContext.newPage();
    const childPassword = "zielony-rower-w-ogrodzie";

    await child.goto(childLink);
    await expect(child.getByRole("heading", { name: "Witaj, Ola" })).toBeVisible();
    await expectTouchFriendly(child);
    await child.getByLabel("Hasło", { exact: true }).fill(childPassword);
    await child.getByRole("button", { name: "Ustaw hasło" }).click();
    await signOut(child, "Ola");
    await expect(child).toHaveURL(/\/sign-in/);
    await expectTouchFriendly(child);

    await child.getByLabel("Nazwa użytkownika").fill("ola");
    await child.getByLabel("Hasło", { exact: true }).fill(childPassword);
    await child.getByRole("button", { name: "Zaloguj się", exact: true }).click();
    await signOut(child, "Ola");
    await expect(child.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
    await child.goto("/members");
    await expect(child).toHaveURL(`${ORIGIN}/sign-in?next=%2Fmembers`);
    await childContext.close();
  });
});
