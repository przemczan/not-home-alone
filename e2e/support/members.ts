import type { MemberColour } from "@nothomealone/contracts";
import type { Page } from "@playwright/test";
import { expect } from "./test.ts";
import { ORIGIN } from "./instance.ts";

/** A tab of a member's page, as the Polish screen names it. */
export type MemberTabName = "Profil" | "Uprawnienia" | "Logowanie" | "Dostęp";

/**
 * Opens a member's page from the Members list, by their display name, on the tab asked for (the
 * page's first when none); answers the member's id.
 */
export async function openMemberPage(
  page: Page,
  displayName: string,
  tab?: MemberTabName,
): Promise<string> {
  await page.goto("/members");
  await page
    .getByRole("list", { name: "Osoby" })
    .getByRole("link", { name: new RegExp(`^${displayName}`) })
    .click();
  await expect(page).toHaveURL(new RegExp(`^${ORIGIN}/members/[^/?]+`));
  await expect(page.getByRole("heading", { level: 1, name: displayName })).toBeVisible();
  if (tab !== undefined) await openTab(page, tab);
  return new URL(page.url()).pathname.split("/").at(-1) ?? "";
}

/** Switches to a tab of the page's tab bar. */
export async function openTab(page: Page, name: string): Promise<void> {
  const tab = page.getByRole("tab", { name });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
}

/**
 * The inline style of an element painted in one of the eight member colours: the design system
 * sets the colour's tones as custom properties its classes read (memberColourTones()).
 */
export function memberColourStyle(colour: MemberColour): RegExp {
  return new RegExp(`--nha-member-strong:\\s*var\\(--nha-member-${colour}\\)`);
}
