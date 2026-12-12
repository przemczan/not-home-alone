import { expect, test } from "@playwright/test";
import { signedInFamily } from "./support/family.ts";

test("the shell loads in the instance's default language", async ({ page }) => {
  await page.goto("/");

  // Signed out, every page leads to sign-in.
  await expect(page.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "pl");
});

test("a client path the server doesn't know falls back to the shell", async ({ browser }) => {
  const [page] = await signedInFamily(browser, [{ role: "child" }]);

  await page.goto("/no/such/page");

  await expect(page.getByRole("heading", { name: "Nie ma takiej strony" })).toBeVisible();
});
