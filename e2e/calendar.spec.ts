import { expect, test } from "./support/test.ts";
import { makeEvent, occurrenceRows, openCalendar } from "./support/calendar.ts";
import { signedInFamily } from "./support/family.ts";
import { unique } from "./support/shopping-list.ts";
import { dayAfter, familyToday, useEnglish } from "./support/tasks.ts";

test("a Parent's weekly event shows live to a Child, who can't change it, and goes with its series", async ({
  browser,
}) => {
  const [parent, child] = await signedInFamily(browser, [{ role: "parent" }, { role: "child" }]);
  await useEnglish(parent);
  await useEnglish(child);
  const title = unique("Swimming lesson");
  const changedTitle = unique("Swimming gala");
  const tomorrow = dayAfter(await familyToday(parent));
  let occurrences = 0;

  await openCalendar(child);

  await test.step("the Child has no way to add an event", async () => {
    await expect(child.getByRole("link", { name: "New event" })).toHaveCount(0);
    await openCalendar(parent);
    await expect(parent.getByRole("link", { name: "New event" })).toBeVisible();
  });

  await test.step("the Parent makes an event that repeats every week", async () => {
    await makeEvent(parent, { title, startDate: tomorrow, startTime: "12:00", repeat: "Weeks" });
    await expect(parent.getByText(/^Every week on /)).toBeVisible();
  });

  await test.step("the Child sees its weekly occurrences live, and may only look at them", async () => {
    // Tomorrow and every week after it, within the 30 days the screen shows, all in one answer.
    await expect(occurrenceRows(child, title).first()).toBeVisible();
    occurrences = await occurrenceRows(child, title).count();
    expect(occurrences, "weekly occurrences in 30 days").toBeGreaterThanOrEqual(4);
    await expect(occurrenceRows(child, title).first()).toContainText("Repeats");
    await occurrenceRows(child, title).first().click();
    await expect(child.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await expect(child.getByText(/^Every week on /)).toBeVisible();
    await expect(child.getByRole("button", { name: "Edit" })).toHaveCount(0);
    await expect(child.getByRole("button", { name: "Delete" })).toHaveCount(0);
    await openCalendar(child);
  });

  await test.step("the Parent renames one occurrence alone", async () => {
    await openCalendar(parent);
    await occurrenceRows(parent, title).first().click();
    await expect(parent.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await parent.getByRole("button", { name: "Edit" }).click();
    await parent.getByLabel("Title").fill(changedTitle);
    await parent.getByRole("button", { name: "Save" }).click();
    const dialog = parent.getByRole("dialog", { name: "Change a repeating event?" });
    await dialog.getByRole("button", { name: "This event" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(parent.getByRole("heading", { name: changedTitle, level: 1 })).toBeVisible();

    await openCalendar(parent);
    await expect(occurrenceRows(parent, changedTitle)).toHaveCount(1);
    await expect(occurrenceRows(parent, title)).toHaveCount(occurrences - 1);
    await expect(occurrenceRows(child, changedTitle)).toHaveCount(1);
    await expect(occurrenceRows(child, title)).toHaveCount(occurrences - 1);
  });

  await test.step("the Parent deletes the whole series, which goes live for the Child too", async () => {
    await occurrenceRows(parent, title).first().click();
    await expect(parent.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await parent.getByRole("button", { name: "Delete" }).click();
    const dialog = parent.getByRole("dialog", { name: "Delete a repeating event?" });
    await dialog.getByRole("button", { name: "All events" }).click();
    await expect(parent).toHaveURL(/\/calendar$/);
    await expect(occurrenceRows(parent, title)).toHaveCount(0);
    await expect(occurrenceRows(parent, changedTitle)).toHaveCount(0);
    await expect(occurrenceRows(child, title)).toHaveCount(0);
    await expect(occurrenceRows(child, changedTitle)).toHaveCount(0);
  });
});
