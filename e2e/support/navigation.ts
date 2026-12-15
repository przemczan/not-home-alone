import { expect, type Locator, type Page } from "@playwright/test";
import { isPhone } from "./layout.ts";

/**
 * Opens a destination, by its name, the way a member would at the page's width: on a phone
 * through the bottom bar, then the More sheet, then the avatar menu (Members, and Settings when
 * the bar has room for every module); from 768px through the side bar.
 */
export async function goTo(page: Page, destination: string): Promise<void> {
  const nav = page.getByRole("navigation", { name: "Główne" });
  await expect(nav).toBeVisible();
  const navLink = nav.getByRole("link", { name: destination });
  if (!isPhone(page) || (await navLink.count()) > 0) {
    await navLink.click();
    return;
  }

  const more = nav.getByRole("button", { name: "Więcej" });
  if ((await more.count()) > 0) {
    await more.click();
    const sheet = page.getByRole("dialog", { name: "Więcej" });
    const sheetLink = sheet.getByRole("link", { name: destination });
    if ((await sheetLink.count()) > 0) {
      await sheetLink.click();
      return;
    }
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
  }

  // The avatar menu's trigger: in the app bar on a phone, at the side bar's foot from 768px.
  await page.getByRole("button", { name: /^Konto: / }).click();
  await page.getByRole("menuitem", { name: destination }).click();
}

/**
 * Where the page shows the family's name, the bell and the avatar menu: the app bar on a phone and
 * on signed-out pages; from 768px, signed in, the side bar, as there is no top bar.
 */
export function familyHeader(page: Page): Locator {
  return page.getByRole("banner").or(page.locator('[data-slot="sidebar"]'));
}
