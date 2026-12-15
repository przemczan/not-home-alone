import { TASKS_MODULE_KEY } from "@nothomealone/contracts";
import type { Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { apiHeaders } from "./support/instance.ts";
import { memberIdOf, memberTimeZone, storedReminders } from "./support/notifications.ts";
import { displayNameOf, unique } from "./support/shopping-list.ts";
import { dayAfter, familyToday, makeTask, useEnglish, wallClockMoment } from "./support/tasks.ts";

/** The member's own time zone, which a task with only a date reminds them in. */
const OWN_TIME_ZONE = "America/New_York";

/** Sets the reminder time of tasks with only a date in Account › Notifications. */
async function setDayTime(page: Page, time: string): Promise<void> {
  await page.goto("/account/notifications");
  // The Calendar card has a Save reminders button of its own.
  const card = page.getByRole("region", { name: "Tasks" });
  await card.getByLabel("Tasks with only a date: remind me at").fill(time);
  await card.getByRole("button", { name: "Save reminders" }).click();
  await expect(page.getByText("Reminders saved")).toBeVisible();
}

test("a task with only a date reminds its assignee at their own time, which follows their setting, until it is done", async ({
  browser,
}) => {
  const [parent] = await signedInFamily(browser, [{ role: "parent" }]);
  await useEnglish(parent);
  const ownZone = await parent.request.patch("/api/v1/account/profile", {
    headers: apiHeaders,
    data: { timeZone: OWN_TIME_ZONE },
  });
  expect(ownZone.status(), "choosing the member's own time zone").toBe(200);
  const memberId = await memberIdOf(parent);
  const zone = await memberTimeZone(parent);
  expect(zone).toBe(OWN_TIME_ZONE);
  const tomorrow = dayAfter(await familyToday(parent));
  const title = unique("Water the plants");
  let taskId = "";

  await test.step("the member sets their date-only reminder time to 07:30", async () => {
    await setDayTime(parent, "07:30");
  });

  await test.step("a task due tomorrow given to themselves reminds them tomorrow at 07:30 their time", async () => {
    await makeTask(parent, { title, givenTo: await displayNameOf(parent), dueDate: tomorrow });
    taskId = new URL(parent.url()).pathname.split("/").at(-1) ?? "";
    expect(storedReminders(TASKS_MODULE_KEY, taskId)).toEqual([
      { memberId, moment: wallClockMoment(tomorrow, "07:30", zone) },
    ]);
  });

  await test.step("changing the setting moves the reminder", async () => {
    await setDayTime(parent, "09:15");
    expect(storedReminders(TASKS_MODULE_KEY, taskId)).toEqual([
      { memberId, moment: wallClockMoment(tomorrow, "09:15", zone) },
    ]);
  });

  await test.step("marking the task done removes the reminder", async () => {
    await parent.goto(`/tasks/${taskId}`);
    await parent.getByRole("button", { name: "Mark done" }).click();
    // The toast's Undo, once the task is done.
    await expect(parent.getByRole("button", { name: "Undo" })).toBeVisible();
    expect(storedReminders(TASKS_MODULE_KEY, taskId)).toEqual([]);
  });
});
