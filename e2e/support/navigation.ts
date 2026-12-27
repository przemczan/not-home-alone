import { expect, type Locator, type Page } from "@playwright/test";
import { isPhone } from "./layout.ts";

/**
 * Opens a destination, by its name, the way a member would at the page's width: on a phone
 * through the bottom bar, else the More sheet (the modules past the bar, Members and Settings);
 * from 768px through the side bar.
 */
export async function goTo(page: Page, destination: string): Promise<void> {
  const nav = page.getByRole("navigation", { name: "Główne" });
  await expect(nav).toBeVisible();
  const navLink = nav.getByRole("link", { name: destination });
  if (!isPhone(page) || (await navLink.count()) > 0) {
    await navLink.click();
    return;
  }

  await nav.getByRole("button", { name: "Więcej" }).click();
  await page
    .getByRole("dialog", { name: "Więcej" })
    .getByRole("link", { name: destination })
    .click();
}

/**
 * Opens a section from a page's tab bar of links: by its tab, or through the bar's More menu when
 * the tab doesn't fit the width.
 */
export async function openTab(tabBar: Locator, name: string): Promise<void> {
  await expect(tabBar).toBeVisible();
  const tab = tabBar.getByRole("link", { name });
  if ((await tab.count()) > 0) {
    await tab.click();
    return;
  }

  // The bar's one button: "More", or the current section's name when it is inside.
  await tabBar.getByRole("button").click();
  await tabBar.page().getByRole("menuitem", { name }).click();
}

/** What marks the open section in a tab bar: its tab, or More naming it. */
export function currentTab(tabBar: Locator): Locator {
  return tabBar.locator("[aria-current]");
}

/**
 * Where the page shows the family's name, the bell and the avatar menu: the app bar on a phone and
 * on signed-out pages; from 768px, signed in, the side bar, as there is no top bar.
 */
export function familyHeader(page: Page): Locator {
  return page.getByRole("banner").or(page.locator('[data-slot="sidebar"]'));
}
