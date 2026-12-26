import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { sessionSchema } from "@nothomealone/contracts";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { apiHeaders } from "./instance.ts";
import { openLive } from "./shopping-list.ts";

/** Switches the page's member to English, which the specs of the tasks screens read their labels in. */
export async function useEnglish(page: Page): Promise<void> {
  const response = await page.request.patch("/api/v1/account/profile", {
    headers: apiHeaders,
    data: { language: "en" },
  });
  expect(response.status(), "choosing English").toBe(200);
}

/** Opens the tasks screen, live, on the My tasks tab. */
export async function openTasks(page: Page): Promise<void> {
  await openLive(page, "/tasks");
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
}

/** Switches the tasks screen to one of its tabs. */
export async function chooseTab(page: Page, tab: "My tasks" | "All" | "Completed"): Promise<void> {
  const button = page.getByRole("tablist", { name: "Which tasks" }).getByRole("tab", { name: tab });
  await button.click();
  await expect(button).toHaveAttribute("aria-selected", "true");
}

/** The row of a task on the tasks screen's current tab, the whole row its link. */
export function taskCard(page: Page, title: string): Locator {
  return page.getByRole("link", { name: title });
}

export interface NewTask {
  readonly title: string;
  readonly steps?: readonly string[];
  /** The display name of the member it is given to; anyone when left out. */
  readonly givenTo?: string;
  readonly private?: boolean;
  /** `YYYY-MM-DD`; none when left out. */
  readonly dueDate?: string;
  /** The Repeat choice, which needs `dueDate`; doesn't repeat when left out. */
  readonly repeat?: "Days" | "Weeks" | "Months" | "Years";
  /** The task's points, which a Parent alone sets; 0 when left out. */
  readonly points?: number;
}

/**
 * Makes a task through the form dialog over the list, waits for the list and its toast, then opens
 * the new task's own page from the All tab, where every task the member may see shows.
 */
export async function makeTask(page: Page, task: NewTask): Promise<void> {
  await page.goto("/tasks/new");
  const form = page.getByRole("dialog", { name: "New task" });
  await form.getByLabel("Title").fill(task.title);
  if (task.givenTo !== undefined) await form.getByLabel("Given to").selectOption(task.givenTo);
  if (task.private === true) await form.getByRole("switch", { name: "Private" }).click();
  if (task.dueDate !== undefined) await form.getByLabel("Due date").fill(task.dueDate);
  if (task.repeat !== undefined) await form.getByLabel("Repeat").selectOption(task.repeat);
  if (task.points !== undefined) {
    await form.getByRole("spinbutton", { name: "Points" }).fill(String(task.points));
  }
  const steps = task.steps ?? [];
  for (const [index, step] of steps.entries()) {
    await form.getByRole("button", { name: "Add a step" }).click();
    await form.getByLabel(`Step ${String(index + 1)}`, { exact: true }).fill(step);
  }
  await form.getByRole("button", { name: "Make the task" }).click();
  await expect(page.getByText(`${task.title} added.`)).toBeVisible();
  await expect(page).toHaveURL(/\/tasks$/);
  await chooseTab(page, "All");
  await openTask(page, task.title);
}

/** Opens a task's page from its card on the tasks screen. */
export async function openTask(page: Page, title: string): Promise<void> {
  await taskCard(page, title).click();
  await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
}

/** The end of a day in which a test doesn't start on it: longer than a test takes. */
const DAY_END_MS = 60_000;

/**
 * Today on the family's wall clock, which due dates and repeats are read in: `YYYY-MM-DD`. Just
 * before midnight it waits for the new day, so that the day doesn't change under the test.
 */
export async function familyToday(page: Page): Promise<string> {
  const response = await page.request.get("/api/v1/session");
  expect(response.status(), "reading the session").toBe(200);
  const session = sessionSchema.parse(await response.json());
  if (!session.signedIn) throw new Error("The session has no signed-in member");
  const { timeZone } = session.family;
  const today = dayIn(timeZone);
  const dayLeft = wallClockMoment(dayAfter(today), "00:00", timeZone) - Date.now();
  if (dayLeft > DAY_END_MS) return today;
  test.setTimeout(test.info().timeout + DAY_END_MS);
  await sleep(dayLeft + 100);
  return dayIn(timeZone);
}

/** The day it is now in a time zone: `YYYY-MM-DD`, as en-CA writes a date. */
function dayIn(timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
}

/** The day after a `YYYY-MM-DD` day. */
export function dayAfter(day: string): string {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, 10);
}

/** The offset of a time zone from UTC at a moment, in milliseconds. */
function zoneOffset(moment: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(new Date(moment));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((entry) => entry.type === type)?.value ?? 0);
  const wallClock = Date.UTC(
    part("year"),
    part("month") - 1,
    part("day"),
    part("hour"),
    part("minute"),
    part("second"),
  );
  return wallClock - Math.floor(moment / 1000) * 1000;
}

/** The moment a `YYYY-MM-DD` day's `HH:MM` is on a time zone's wall clock, in milliseconds. */
export function wallClockMoment(day: string, time: string, timeZone: string): number {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  const asUtc = Date.UTC(year, month - 1, date, hour, minute);
  // Once from the guess, then again from the first answer, in case daylight saving lies between.
  const first = asUtc - zoneOffset(asUtc, timeZone);
  return asUtc - zoneOffset(first, timeZone);
}

/** How the toast naming a repeating task's next copy says its day, in English: "Due Dec 14, 2026". */
export function dueOn(day: string): string {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return `Due ${new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(year, month - 1, date))}`;
}

/**
 * How a task row and the task page's Details say a day after today is due, in English:
 * "Mon, Dec 14", with the year only when it isn't today's.
 */
export function dueDay(day: string, today: string): string {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return new Intl.DateTimeFormat("en", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
  }).format(new Date(year, month - 1, date));
}

/** Chooses an item of the task page's ⋯ menu: Share with the family, Undo done or Delete. */
export async function chooseFromTaskMenu(
  page: Page,
  item: "Share with the family" | "Undo done" | "Delete",
): Promise<void> {
  await page.getByRole("button", { name: "More for this task" }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

/** Opens the rewards screen, live. */
export async function openRewards(page: Page): Promise<void> {
  await openLive(page, "/rewards");
  await expect(page.getByRole("heading", { name: "Rewards", level: 1 })).toBeVisible();
}

/**
 * The card or row naming a reward or a purchase in one of the rewards screen's lists: "Rewards",
 * "My purchases" or "Waiting to hand over".
 */
export function rewardsRow(page: Page, list: string, name: string): Locator {
  return page.getByRole("list", { name: list }).getByRole("listitem").filter({ hasText: name });
}

/** Makes a reward through the rewards screen's form, as a Parent, which opens the screen first. */
export async function makeReward(
  page: Page,
  reward: { name: string; cost: number },
): Promise<void> {
  await openRewards(page);
  await page.getByRole("button", { name: "New reward" }).first().click();
  const dialog = page.getByRole("dialog", { name: "New reward" });
  await dialog.getByLabel("Name").fill(reward.name);
  await dialog.getByLabel("Cost", { exact: true }).fill(String(reward.cost));
  await dialog.getByRole("button", { name: "Add the reward" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(rewardsRow(page, "Rewards", reward.name)).toBeVisible();
}

/** Adds points to a member's total by hand on the Points page, as a Parent. */
export async function addPointsByHand(
  page: Page,
  change: { member: string; points: number; reason: string },
): Promise<void> {
  await openLive(page, "/rewards/points");
  await page
    .getByRole("list", { name: "Whose history" })
    .getByRole("button", { name: change.member })
    .click();
  await page.getByRole("button", { name: "Add or take away points" }).click();
  const dialog = page.getByRole("dialog", { name: "Add or take away points" });
  await dialog.getByLabel("Points").fill(String(change.points));
  await dialog.getByLabel("Reason").fill(change.reason);
  await dialog.getByRole("button", { name: `Add ${change.points} point` }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("list", { name: "History", exact: true }).getByRole("listitem").first(),
  ).toContainText(change.reason);
}

/**
 * Gives the page's member a display name of letters alone, unique to the test, and answers it: an
 * `@` and the letters of its last word then list that member alone to mention, as a name with a
 * digit or a dash can't be typed after `@`.
 */
export async function useLettersName(page: Page, first: string): Promise<string> {
  const letters = randomUUID()
    .replaceAll("-", "")
    .slice(0, 10)
    .replace(/./g, (digit) => String.fromCharCode(97 + Number.parseInt(digit, 16)));
  const displayName = `${first} Q${letters}`;
  const response = await page.request.patch("/api/v1/account/profile", {
    headers: apiHeaders,
    data: { displayName },
  });
  expect(response.status(), "choosing a display name").toBe(200);
  return displayName;
}

/** The Comments section of a task's page. */
export function commentsSection(page: Page): Locator {
  return page.getByRole("region", { name: "Comments" });
}

/** The comment on a task's page that holds the text. */
export function commentRow(page: Page, text: string): Locator {
  return commentsSection(page).getByRole("listitem").filter({ hasText: text });
}

/**
 * Writes a comment on the task's page and sends it, first mentioning a member when asked: `@` and
 * the start of their name, then their name chosen from the list.
 */
export async function sendComment(
  page: Page,
  comment: { readonly text: string; readonly mention?: { typed: string; name: string } },
): Promise<void> {
  const section = commentsSection(page);
  const box = section.getByRole("combobox", { name: "Comment" });
  if (comment.mention !== undefined) {
    await box.pressSequentially(`@${comment.mention.typed}`);
    await section.getByRole("option", { name: comment.mention.name }).click();
    await expect(box).toHaveValue(`@${comment.mention.name} `);
  }
  await box.pressSequentially(comment.text);
  await section.getByRole("button", { name: "Send" }).click();
  await expect(box).toHaveValue("");
  await expect(commentRow(page, comment.text)).toBeVisible();
}
