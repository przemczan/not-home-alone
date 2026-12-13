import { expect, test, type Page } from "@playwright/test";
import { FAMILY_NAME, ORIGIN, printSetupLink, saveFirstAdmin } from "./support/instance.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { goTo } from "./support/navigation.ts";

/** Signs the member out from their avatar menu. */
async function signOut(page: Page, displayName: string): Promise<void> {
  await page.getByRole("button", { name: `Konto: ${displayName}` }).click();
  await page.getByRole("menuitem", { name: "Wyloguj się" }).click();
}

// The instance's first admin can be made only once, so this journey runs once, before all the
// others (the `journey` project in playwright.config.ts), and keeps the admin's credentials for them.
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

  const admin = { username: "mama", password: "przepis-na-pierogi-babci" };
  await test.step("the first admin sets up their account from the link", async () => {
    await page.goto(setupLink);
    await expect(page.getByRole("heading", { name: "Skonfiguruj NotHomeAlone" })).toBeVisible();
    // The token is read, then cleared from the address, so it isn't left in the history.
    await expect(page).toHaveURL(`${ORIGIN}/setup`);
    await expectTouchFriendly(page);
    await page.getByLabel("Nazwa użytkownika").fill(admin.username);
    await page.getByLabel("Nazwa wyświetlana").fill("Mama");
    await page.getByLabel("Hasło", { exact: true }).fill(admin.password);
    await page.getByRole("button", { name: "Dalej" }).click();

    await expect(page.getByRole("heading", { name: "Twoja rodzina" })).toBeVisible();
    await expectTouchFriendly(page);
    // The server's own zone is offered; the run environment's is whatever its host's is.
    await expect(page.getByLabel("Strefa czasowa")).not.toHaveValue("");
    await page.getByLabel("Nazwa rodziny").fill(FAMILY_NAME);
    await page.getByRole("button", { name: "Załóż konto" }).click();
    await expect(page.getByRole("button", { name: "Konto: Mama" })).toBeVisible();
    await expect(page.getByRole("banner")).toContainText(FAMILY_NAME);
  });
  saveFirstAdmin(admin);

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
    await page.getByLabel("Nazwa użytkownika").fill("ola");
    await page.getByLabel("Nazwa wyświetlana").fill("Ola");
    // An admin also sees Invitations, which asks for a role too.
    await page
      .getByRole("radiogroup", { name: "Rola" })
      .getByRole("radio", { name: "Dziecko" })
      .check();
    await page.getByRole("button", { name: "Dodaj osobę" }).click();
    const link = page.getByRole("group", { name: "Link konfiguracyjny" }).locator("code");
    await expect(link).toHaveText(new RegExp(`^${ORIGIN}/setup#`));
    childLink = (await link.textContent()) ?? "";
    await expect(page.getByRole("listitem").filter({ hasText: "Ola" })).toContainText("Dziecko");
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
    await child.getByRole("button", { name: "Zaloguj się" }).click();
    await signOut(child, "Ola");
    await expect(child.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
    await child.goto("/members");
    await expect(child).toHaveURL(`${ORIGIN}/sign-in?next=%2Fmembers`);
    await childContext.close();
  });
});
