import { expect, type Locator, type Page } from "@playwright/test";
import { isPhone } from "./layout.ts";

/**
 * Opens a destination, by its name, the way a member would at the page's width: on a phone
 * through the bottom bar, else the More sheet (the modules past the bar, Members and Settings);
 * from 768px through the side bar, else its avatar menu (Settings).
 */
export async function goTo(page: Page, destination: string): Promise<void> {
  const nav = page.getByRole("navigation", { name: "Główne" });
  await expect(nav).toBeVisible();
  const navLink = nav.getByRole("link", { name: destination });
  if ((await navLink.count()) > 0) {
    await navLink.click();
    return;
  }

  if (!isPhone(page)) {
    await page.getByRole("button", { name: /^Konto: / }).click();
    await page.getByRole("menuitem", { name: destination }).click();
    return;
  }

  await nav.getByRole("button", { name: "Więcej" }).click();
  await page
    .getByRole("dialog", { name: "Więcej" })
    .getByRole("link", { name: destination })
    .click();
}

/**
 * Where the page shows the family's name, the bell and the avatar menu: the app bar on a phone and
 * on signed-out pages; from 768px, signed in, the side bar, as there is no top bar.
 */
export function familyHeader(page: Page): Locator {
  return page.getByRole("banner").or(page.locator('[data-slot="sidebar"]'));
}
