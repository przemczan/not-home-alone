import { expect, test, type Page } from "@playwright/test";
import { ORIGIN, printSetupLink, saveFirstAdmin } from "./support/instance.ts";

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
  });

  const setupLink = printSetupLink();
  expect(setupLink).toMatch(/^http:\/\/localhost:8471\/setup#[\w-]{43}$/);

  const admin = { username: "mama", password: "przepis-na-pierogi-babci" };
  await test.step("the first admin sets up their account from the link", async () => {
    await page.goto(setupLink);
    await expect(page.getByRole("heading", { name: "Skonfiguruj NotHomeAlone" })).toBeVisible();
    // The token is read, then cleared from the address, so it isn't left in the history.
    await expect(page).toHaveURL(`${ORIGIN}/setup`);
    await page.getByLabel("Nazwa użytkownika").fill(admin.username);
    await page.getByLabel("Nazwa wyświetlana").fill("Mama");
    await page.getByLabel("Hasło").fill(admin.password);
    await page.getByRole("button", { name: "Załóż konto" }).click();
    await expect(page.getByRole("button", { name: "Konto: Mama" })).toBeVisible();
  });
  saveFirstAdmin(admin);

  await test.step("the set-up link works once, and no other is printed", async () => {
    const stranger = await browser.newContext();
    const strangerPage = await stranger.newPage();
    await strangerPage.goto(setupLink);
    await expect(
      strangerPage.getByRole("heading", { name: "Ten link konfiguracyjny nie działa" }),
    ).toBeVisible();
    await stranger.close();
    expect(() => printSetupLink()).toThrow(/admin/i);
  });

  let childLink = "";
  await test.step("the admin adds a Child", async () => {
    await page.getByRole("link", { name: "Osoby" }).click();
    await page.getByLabel("Nazwa użytkownika").fill("ola");
    await page.getByLabel("Nazwa wyświetlana").fill("Ola");
    await page.getByRole("radio", { name: "Dziecko" }).check();
    await page.getByRole("button", { name: "Dodaj osobę" }).click();
    const link = page.getByRole("textbox", { name: "Link konfiguracyjny" });
    await expect(link).toHaveValue(new RegExp(`^${ORIGIN}/setup#`));
    childLink = await link.inputValue();
    await expect(page.getByRole("listitem").filter({ hasText: "Ola" })).toContainText("Dziecko");
  });

  await test.step("the Child sets a password in their own browser, then signs out and in", async () => {
    const childContext = await browser.newContext();
    const child = await childContext.newPage();
    const childPassword = "zielony-rower-w-ogrodzie";

    await child.goto(childLink);
    await expect(child.getByRole("heading", { name: "Witaj, Ola" })).toBeVisible();
    await child.getByLabel("Hasło").fill(childPassword);
    await child.getByRole("button", { name: "Ustaw hasło" }).click();
    await signOut(child, "Ola");
    await expect(child).toHaveURL(/\/sign-in/);

    await child.getByLabel("Nazwa użytkownika").fill("ola");
    await child.getByLabel("Hasło").fill(childPassword);
    await child.getByRole("button", { name: "Zaloguj się" }).click();
    await signOut(child, "Ola");
    await expect(child.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
    await child.goto("/members");
    await expect(child).toHaveURL(`${ORIGIN}/sign-in?next=%2Fmembers`);
    await childContext.close();
  });
});
