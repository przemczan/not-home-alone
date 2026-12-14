import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { signedInMember } from "./support/family.ts";
import { ORIGIN } from "./support/instance.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import {
  enterCode,
  expectQrCode,
  readSetupKey,
  saveRecoveryCodes,
} from "./support/second-factor.ts";
import { nextTotpCode } from "./support/totp.ts";

// Each test changes how its own new member signs in, so the first admin, whom the other tests
// sign in as, is left as it was. The first admin's set-up with an authenticator app, and their
// sign-in with its code, are in accounts-journey.spec.ts.

const SIGN_IN_FAILED = "Nazwa użytkownika lub hasło są nieprawidłowe.";

/** Opens Account › Sign-in methods from the avatar menu. */
async function openSignInMethods(page: Page, displayName: string): Promise<void> {
  await page.getByRole("button", { name: `Konto: ${displayName}` }).click();
  await page.getByRole("menuitem", { name: "Metody logowania" }).click();
  await expect(page).toHaveURL(`${ORIGIN}/account/sign-in-methods`);
  await expect(page.getByRole("heading", { level: 1, name: "Metody logowania" })).toBeVisible();
}

async function signOut(page: Page, displayName: string): Promise<void> {
  await page.getByRole("button", { name: `Konto: ${displayName}` }).click();
  await page.getByRole("menuitem", { name: "Wyloguj się" }).click();
  await expect(page.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
}

/** Fills the sign-in page's password step and submits it. */
async function enterPassword(page: Page, username: string, password: string): Promise<void> {
  await page.getByLabel("Nazwa użytkownika").fill(username);
  await page.getByLabel("Hasło", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Zaloguj się", exact: true }).click();
}

test("a member adds an authenticator app, signs in with its code or a recovery code, and removes it", async ({
  browser,
}) => {
  const { page, credentials } = await signedInMember(browser, "parent");
  const { username, password } = credentials;
  const apps = page.getByRole("list", { name: "Aplikacje uwierzytelniające" });
  let setupKey = "";
  let lastUsedStep: number | null = null;
  let recoveryCodes: readonly string[] = [];
  try {
    await test.step("the member adds an app in Account › Sign-in methods", async () => {
      await page.goto("/");
      await openSignInMethods(page, username);
      await expect(
        page.getByText("Kody odzyskiwania dostaniesz z pierwszą aplikacją uwierzytelniającą."),
      ).toBeVisible();
      await expectTouchFriendly(page);

      await page.getByRole("button", { name: "Dodaj aplikację uwierzytelniającą" }).click();
      const name = page.getByLabel("Nazwa", { exact: true });
      await expect(name).toHaveValue("Aplikacja uwierzytelniająca");
      await expectQrCode(page);
      await expectTouchFriendly(page);
      await name.fill("Telefon");
      setupKey = await readSetupKey(page);
      const { code, step } = await nextTotpCode(setupKey, null);
      await enterCode(page, "Kod z aplikacji", code);
      await page.getByRole("button", { name: "Dodaj aplikację", exact: true }).click();
      lastUsedStep = step;

      // The first app comes with the recovery codes, shown only this once.
      await expect(page.getByRole("list", { name: "Twoje kody odzyskiwania" })).toBeVisible();
      await expectTouchFriendly(page);
      recoveryCodes = await saveRecoveryCodes(page, "Gotowe");
      await expect(apps.getByRole("listitem")).toHaveCount(1);
      await expect(apps.getByRole("listitem")).toContainText("Telefon");
      await expect(page.getByText("Zostało 10 z 10 kodów odzyskiwania.")).toBeVisible();
    });

    await test.step("signing in asks for the app's code after the password", async () => {
      await signOut(page, username);
      await enterPassword(page, username, password);
      await expect(page.getByRole("heading", { name: "Wpisz kod" })).toBeVisible();
      await expectTouchFriendly(page);
      const { code, step } = await nextTotpCode(setupKey, lastUsedStep);
      await enterCode(page, "Kod uwierzytelniający", code);
      await page.getByRole("button", { name: "Sprawdź" }).click();
      await expect(page.getByRole("button", { name: `Konto: ${username}` })).toBeVisible();
      await expect(page).toHaveURL(`${ORIGIN}/`);
      lastUsedStep = step;

      // A code works once: the same one is refused at the next sign-in.
      await signOut(page, username);
      await enterPassword(page, username, password);
      await enterCode(page, "Kod uwierzytelniający", code);
      await page.getByRole("button", { name: "Sprawdź" }).click();
      await expect(
        page.getByText(
          "Ten kod jest nieprawidłowy lub wygasł. Wpisz kod, który aplikacja pokazuje teraz.",
        ),
      ).toBeVisible();
    });

    await test.step("a recovery code signs in instead, once", async () => {
      await page.getByRole("button", { name: "Użyj kodu odzyskiwania" }).click();
      await expect(page.getByRole("group", { name: "Kod uwierzytelniający" })).toHaveCount(0);
      await expectTouchFriendly(page);
      const recoveryCode = page.getByLabel("Kod odzyskiwania");
      await recoveryCode.fill(recoveryCodes[0] ?? "");
      await page.getByRole("button", { name: "Sprawdź" }).click();
      await expect(page.getByRole("button", { name: `Konto: ${username}` })).toBeVisible();

      await signOut(page, username);
      await enterPassword(page, username, password);
      await page.getByRole("button", { name: "Użyj kodu odzyskiwania" }).click();
      await recoveryCode.fill(recoveryCodes[0] ?? "");
      await page.getByRole("button", { name: "Sprawdź" }).click();
      await expect(
        page.getByText("Ten kod odzyskiwania jest nieprawidłowy albo został już użyty."),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Użyj aplikacji uwierzytelniającej" }),
      ).toBeVisible();
      // Another code works, typed in any case and without its hyphen. (Another code of the app
      // would have to wait up to 30 seconds for a later step.)
      await recoveryCode.fill((recoveryCodes[1] ?? "").toUpperCase().replace("-", ""));
      await page.getByRole("button", { name: "Sprawdź" }).click();
      await expect(page.getByRole("button", { name: `Konto: ${username}` })).toBeVisible();
    });

    await test.step("new recovery codes replace the old ones", async () => {
      await openSignInMethods(page, username);
      await expect(page.getByText("Zostało 8 z 10 kodów odzyskiwania.")).toBeVisible();
      await page.getByRole("button", { name: "Utwórz nowe kody" }).click();
      const dialog = page.getByRole("dialog", { name: "Utworzyć nowe kody odzyskiwania?" });
      await expect(dialog).toBeVisible();
      await expectTouchFriendly(page);
      await dialog.getByRole("button", { name: "Utwórz nowe kody" }).click();
      await expect(dialog).toBeHidden();
      const newCodes = await saveRecoveryCodes(page, "Gotowe");
      expect(newCodes).not.toEqual(recoveryCodes);
      await expect(page.getByText("Zostało 10 z 10 kodów odzyskiwania.")).toBeVisible();
    });

    await test.step("once the app is removed, the password alone signs in", async () => {
      await apps.getByRole("button", { name: "Usuń Telefon" }).click();
      const dialog = page.getByRole("dialog", { name: "Usunąć Telefon?" });
      await expect(dialog).toBeVisible();
      await expectTouchFriendly(page);
      await dialog.getByRole("button", { name: "Usuń", exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(apps).toHaveCount(0);
      await expect(
        page.getByText("Kody odzyskiwania dostaniesz z pierwszą aplikacją uwierzytelniającą."),
      ).toBeVisible();

      await signOut(page, username);
      await enterPassword(page, username, password);
      await expect(page.getByRole("button", { name: `Konto: ${username}` })).toBeVisible();
    });
  } finally {
    await page.context().close();
  }
});

test("a member changes their password in Account › Sign-in methods", async ({ browser }) => {
  const { page, credentials } = await signedInMember(browser, "child");
  const { username, password } = credentials;
  const newPassword = `nowe ${randomUUID()}`;
  try {
    await page.goto("/");
    await openSignInMethods(page, username);
    // The password is the member's only way of signing in, so it can't be removed.
    await expect(page.getByRole("button", { name: "Usuń hasło" })).toBeDisabled();
    await expect(
      page.getByText("Hasło to Twój jedyny sposób logowania, więc nie można go usunąć."),
    ).toBeVisible();

    await page.getByRole("button", { name: "Zmień hasło" }).click();
    await page.getByLabel("Nowe hasło", { exact: true }).fill(newPassword);
    await expectTouchFriendly(page);
    // The server is made to ask for the password first, as it does once the sign-in has aged.
    await page.route(
      "**/api/v1/account/password",
      (route) =>
        route.fulfill({
          status: 403,
          contentType: "application/problem+json",
          json: {
            // problemTypes.recentSignInRequired in @nothomealone/contracts.
            type: "/problems/recent-sign-in-required",
            title: "Recent sign-in required",
            status: 403,
          },
        }),
      { times: 1 },
    );
    await page.getByRole("button", { name: "Zapisz hasło" }).click();
    const confirm = page.getByRole("dialog", { name: "Potwierdź hasło" });
    await confirm.getByLabel("Hasło", { exact: true }).fill(password);
    await confirm.getByRole("button", { name: "Potwierdź hasło" }).click();
    await expect(confirm).toBeHidden();
    await expect(page.getByText("Hasło zmienione")).toBeVisible();
    await expect(page.getByRole("button", { name: "Zmień hasło" })).toBeVisible();

    await signOut(page, username);
    await enterPassword(page, username, password);
    await expect(page.getByText(SIGN_IN_FAILED)).toBeVisible();
    await enterPassword(page, username, newPassword);
    await expect(page.getByRole("button", { name: `Konto: ${username}` })).toBeVisible();
  } finally {
    await page.context().close();
  }
});
