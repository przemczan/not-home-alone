import { expect, test } from "@playwright/test";

test("the browser renders a page", async ({ page }) => {
  await page.setContent("<h1>NotHomeAlone</h1>");

  await expect(page.getByRole("heading", { name: "NotHomeAlone" })).toBeVisible();
});
