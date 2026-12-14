import { expect, type Locator, type Page } from "@playwright/test";
import { openLive } from "./shopping-list.ts";
import { familyToday } from "./tasks.ts";

/** A `YYYY-MM-DD` day as a date at midnight UTC. */
export function utcDay(day: string): Date {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date));
}

/** The day `days` days after a `YYYY-MM-DD` day. */
export function addDays(day: string, days: number): string {
  const date = utcDay(day);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * The 3rd of the month after the family's today: always ahead, and early enough in its month that
 * a weekly event starting on it falls on four days of that month's grid and list.
 */
export async function thirdOfNextMonth(page: Page): Promise<string> {
  const today = utcDay(await familyToday(page));
  return new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 3))
    .toISOString()
    .slice(0, 10);
}

/** How the toolbar titles a month: "January 2027". */
export function monthTitle(day: string): string {
  return new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    utcDay(day),
  );
}

/** A pattern matching a name that starts with the text, taken literally. */
export function startingWith(text: string): RegExp {
  return new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
}

/** The events with the title the views draw: each a button named by its title, then its time. */
export function viewEvents(scope: Page | Locator, title: string): Locator {
  return scope.getByRole("button", { name: startingWith(title) });
}

/** The calendar screen at an address, live, once its toolbar shows the range. */
export async function openView(page: Page, address: string, title: string | RegExp): Promise<void> {
  await openLive(page, address);
  await expect(page.getByRole("heading", { name: "Calendar", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: title, level: 2 }).first()).toBeVisible();
}

/** Opens the calendar's list view, live, at the calendar month of a `YYYY-MM-DD` day. */
export async function openCalendar(page: Page, day: string): Promise<void> {
  await openView(page, `/calendar?view=list&date=${day}`, monthTitle(day));
}

/** A day's cell of the month grid. */
export function monthCell(page: Page, day: string): Locator {
  return page.locator(`[role=cell][data-date="${day}"]`);
}

/** Switches the screen's view with its segmented control. */
export async function chooseView(
  page: Page,
  view: "Month" | "Week" | "Day" | "List",
): Promise<void> {
  await page.getByRole("radio", { name: view }).click();
  await expect(page.getByRole("radio", { name: view })).toBeChecked();
}

/** An occurrence's page: its event's address with `?at=` the occurrence's wall clock. */
export function occurrenceAddress(day: string, time: string): RegExp {
  return new RegExp(`/calendar/events/[^/?]+\\?at=${day}T${time.replace(":", "(:|%3A)")}$`);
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
