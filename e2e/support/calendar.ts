import { expect, type Locator, type Page } from "@playwright/test";
import { openLive } from "./shopping-list.ts";

/** Opens the calendar screen, live. */
export async function openCalendar(page: Page): Promise<void> {
  await openLive(page, "/calendar");
  await expect(page.getByRole("heading", { name: "Calendar", level: 1 })).toBeVisible();
}

/**
 * The rows of the calendar screen that are occurrences of an event with the title: each row is a
 * link whose name starts with the title, then its time.
 */
export function occurrenceRows(page: Page, title: string): Locator {
  const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return page.getByRole("link", { name: new RegExp(`^${escaped} `) });
}

export interface NewEvent {
  readonly title: string;
  /** `YYYY-MM-DD`. */
  readonly startDate: string;
  /** `HH:MM`, on the family's clock; the end keeps the event's hour after it. */
  readonly startTime: string;
  /** The Repeat choice; doesn't repeat when left out. */
  readonly repeat?: "Days" | "Weeks" | "Months" | "Years";
}

/** Makes an event through the form, and waits for the new event's own page. */
export async function makeEvent(page: Page, event: NewEvent): Promise<void> {
  await page.goto("/calendar/new");
  await page.getByLabel("Title").fill(event.title);
  await page.getByLabel("Start date").fill(event.startDate);
  await page.getByLabel("Start time").fill(event.startTime);
  if (event.repeat !== undefined) await page.getByLabel("Repeat").selectOption(event.repeat);
  await page.getByRole("button", { name: "Make the event" }).click();
  await expect(page).toHaveURL(/\/calendar\/events\/[^/]+/);
  await expect(page.getByRole("heading", { name: event.title, level: 1 })).toBeVisible();
}
