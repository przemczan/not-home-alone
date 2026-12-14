import { expect, test } from "./support/test.ts";
import { makeEvent, openCalendar, thirdOfNextMonth, viewEvents } from "./support/calendar.ts";
import { signedInFamily } from "./support/family.ts";
import { unique } from "./support/shopping-list.ts";
import { useEnglish } from "./support/tasks.ts";

test("a Parent's weekly event shows live to a Child, who can't change it, and goes with its series", async ({
  browser,
}) => {
  const [parent, child] = await signedInFamily(browser, [{ role: "parent" }, { role: "child" }]);
  await useEnglish(parent);
  await useEnglish(child);
  const title = unique("Swimming lesson");
  const changedTitle = unique("Swimming gala");
  // The 3rd of next month, so the list of its month holds the event's first four weeks at least.
  // Made at midday on the family's clock, so it falls on the same day in the browser's zone.
  const start = await thirdOfNextMonth(parent);
  let occurrences = 0;

  await openCalendar(child, start);

  await test.step("the Child has no way to add an event", async () => {
    await expect(child.getByRole("link", { name: "New event" })).toHaveCount(0);
    await openCalendar(parent, start);
    await expect(parent.getByRole("link", { name: "New event" })).toBeVisible();
  });

  await test.step("the Parent makes an event that repeats every week", async () => {
    await makeEvent(parent, { title, startDate: start, startTime: "12:00", repeat: "Weeks" });
    await expect(parent.getByText(/^Every week on /)).toBeVisible();
  });

  await test.step("the Child sees its weekly occurrences live, and may only look at them", async () => {
    // Every week of the month from the 3rd on, all in one answer.
    await expect(viewEvents(child, title).nth(3)).toBeVisible();
    occurrences = await viewEvents(child, title).count();
    expect(occurrences, "weekly occurrences in the month").toBeGreaterThanOrEqual(4);
    await viewEvents(child, title).first().click();
    await expect(child.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await expect(child.getByText(/^Every week on /)).toBeVisible();
    await expect(child.getByRole("button", { name: "Edit" })).toHaveCount(0);
    await expect(child.getByRole("button", { name: "Delete" })).toHaveCount(0);
    await openCalendar(child, start);
  });

  await test.step("the Parent renames one occurrence alone", async () => {
    await openCalendar(parent, start);
    await viewEvents(parent, title).first().click();
    await expect(parent.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await parent.getByRole("button", { name: "Edit" }).click();
    await parent.getByLabel("Title").fill(changedTitle);
    await parent.getByRole("button", { name: "Save" }).click();
    const dialog = parent.getByRole("dialog", { name: "Change a repeating event?" });
    await dialog.getByRole("button", { name: "This event" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(parent.getByRole("heading", { name: changedTitle, level: 1 })).toBeVisible();

    await openCalendar(parent, start);
    await expect(viewEvents(parent, changedTitle)).toHaveCount(1);
    await expect(viewEvents(parent, title)).toHaveCount(occurrences - 1);
    await expect(viewEvents(child, changedTitle)).toHaveCount(1);
    await expect(viewEvents(child, title)).toHaveCount(occurrences - 1);
  });

  await test.step("the Parent deletes the whole series, which goes live for the Child too", async () => {
    await viewEvents(parent, title).first().click();
    await expect(parent.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await parent.getByRole("button", { name: "Delete" }).click();
    const dialog = parent.getByRole("dialog", { name: "Delete a repeating event?" });
    await dialog.getByRole("button", { name: "All events" }).click();
    // Deleting leads back to the calendar in its default view, this month's.
    await expect(parent).toHaveURL(/\/calendar$/);
    // The Child's list of the event's month, open all along, empties without a reload.
    await expect(viewEvents(child, title)).toHaveCount(0);
    await expect(viewEvents(child, changedTitle)).toHaveCount(0);
    await openCalendar(parent, start);
    await expect(viewEvents(parent, title)).toHaveCount(0);
    await expect(viewEvents(parent, changedTitle)).toHaveCount(0);
  });
});
