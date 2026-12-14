import { expect, type Page } from "@playwright/test";

/** Opens the app and waits until its service worker controls the page, which takes a reload. */
export async function openControlledByServiceWorker(page: Page): Promise<void> {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);
}
