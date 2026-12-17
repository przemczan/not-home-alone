import { expect, test } from "./support/test.ts";
import { watchCspViolations } from "./support/csp.ts";
import { signedInFamily } from "./support/family.ts";

/*
 * The overlays whose libraries write styles while they open, animate and close (Radix, Motion,
 * Vaul, Sonner), in a real browser under the server's CSP (`style-src 'self'`): none of them may
 * be refused a style.
 */

test("the More sheet, a Drawer, opens and closes on a phone under the CSP", async ({ browser }) => {
  const [page] = await signedInFamily(browser, [{ role: "parent" }]);
  const cspViolations = await watchCspViolations(page);
  await page.setViewportSize({ width: 360, height: 800 });

  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Główne" })
    .getByRole("button", { name: "Więcej" })
    .click();

  const sheet = page.getByRole("dialog", { name: "Więcej" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("link", { name: "Notatki" })).toBeVisible();
  await expect(sheet.getByRole("link", { name: "Osoby" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  expect(await cspViolations()).toEqual([]);
});

test("the account menu and a Dialog open and close under the CSP", async ({ browser }) => {
  const [page] = await signedInFamily(browser, [{ role: "parent" }]);
  const cspViolations = await watchCspViolations(page);

  await page.goto("/");
  await page.getByRole("button", { name: /^Konto: / }).click();
  await page.getByRole("menuitem", { name: "Sesje" }).click();
  await expect(page.getByRole("heading", { name: "Konto", level: 1 })).toBeVisible();

  await page.getByRole("button", { name: "Wyloguj wszędzie" }).click();
  const dialog = page.getByRole("dialog", { name: "Wylogować wszędzie?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Anuluj" }).click();
  await expect(dialog).toBeHidden();
  expect(await cspViolations()).toEqual([]);
});

test("a Toast shows under the CSP", async ({ browser }) => {
  const [page] = await signedInFamily(browser, [{ role: "parent" }]);
  const cspViolations = await watchCspViolations(page);

  await page.goto("/account/profile");
  await page.getByLabel("Strefa czasowa", { exact: true }).selectOption("America/New_York");
  await page
    .getByRole("region", { name: "Język i strefa czasowa" })
    .getByRole("button", { name: "Zapisz zmiany" })
    .click();
  await expect(page.getByText("Zmiany zapisane.")).toBeVisible();
  expect(await cspViolations()).toEqual([]);
});
