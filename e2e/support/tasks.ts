import { expect, type Locator, type Page } from "@playwright/test";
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

/** The card of a task on the tasks screen's current tab. */
export function taskCard(page: Page, title: string): Locator {
  return page.getByRole("link", { name: title });
}

export interface NewTask {
  readonly title: string;
  readonly steps?: readonly string[];
  /** The display name of the member it is given to; anyone when left out. */
  readonly givenTo?: string;
  readonly private?: boolean;
}

/** Makes a task through the form, and waits for the new task's own page. */
export async function makeTask(page: Page, task: NewTask): Promise<void> {
  await page.goto("/tasks/new");
  await page.getByLabel("Title").fill(task.title);
  if (task.givenTo !== undefined) await page.getByLabel("Given to").selectOption(task.givenTo);
  if (task.private === true) await page.getByRole("switch", { name: "Private" }).click();
  const steps = task.steps ?? [];
  for (const [index, step] of steps.entries()) {
    await page.getByRole("button", { name: "Add a step" }).click();
    await page.getByLabel(`Step ${String(index + 1)}`, { exact: true }).fill(step);
  }
  await page.getByRole("button", { name: "Make the task" }).click();
  await expect(page).toHaveURL(/\/tasks\/(?!new$)[^/]+$/);
  await expect(page.getByRole("heading", { name: task.title, level: 1 })).toBeVisible();
}

/** Opens a task's page from its card on the tasks screen. */
export async function openTask(page: Page, title: string): Promise<void> {
  await taskCard(page, title).click();
  await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
}
