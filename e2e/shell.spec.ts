import { expect, test } from "@playwright/test";

test("the shell loads in the instance's default language", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Witaj w NotHomeAlone" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "pl");
});

test("a client path the server doesn't know falls back to the shell", async ({ page }) => {
  await page.goto("/no/such/page");

  await expect(page.getByRole("heading", { name: "Nie ma takiej strony" })).toBeVisible();
});
