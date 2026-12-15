import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { unique } from "./support/shopping-list.ts";
import {
  chooseFromTaskMenu,
  chooseTab,
  dayAfter,
  dueDay,
  dueOn,
  familyToday,
  makeTask,
  openTask,
  openTasks,
  taskCard,
  useEnglish,
} from "./support/tasks.ts";

test("a daily task makes its next copy when done, takes it back on undo, and goes with its series", async ({
  browser,
}) => {
  const [parent] = await signedInFamily(browser, [{ role: "parent" }]);
  await useEnglish(parent);
  const title = unique("Water the plants");
  const today = await familyToday(parent);
  const tomorrow = dayAfter(today);

  /** Back to the tasks, on the All tab, where every open copy shows. */
  async function openAll(): Promise<void> {
    await openTasks(parent);
    await chooseTab(parent, "All");
  }

  /**
   * Marks the open task on its page done, and waits for the toast naming the next copy's day; it
   * then dismisses the toast, so a later one is never mistaken for it.
   */
  async function markDone(): Promise<void> {
    await parent.getByRole("button", { name: "Mark done" }).click();
    await expect(parent.getByText(`${title} done.`)).toBeVisible();
    await expect(parent.getByRole("button", { name: "Undo" })).toBeVisible();
    await expect(
      parent.getByText(`The next one is on the list. ${dueOn(tomorrow)}.`),
    ).toBeVisible();
    // The "added." toast of making the task may still show, so dismiss this one by its words.
    await parent
      .getByRole("listitem")
      .filter({ hasText: `${title} done.` })
      .getByRole("button", { name: "Dismiss" })
      .click();
    await expect(parent.getByText("The next one is on the list")).toHaveCount(0);
  }

  await test.step("the Parent makes a task due today that repeats every day", async () => {
    await makeTask(parent, { title, dueDate: today, repeat: "Days" });
    await expect(parent.getByText("Every day")).toBeVisible();
  });

  await test.step("marking it done makes a copy due tomorrow", async () => {
    await markDone();
    await openAll();
    await expect(taskCard(parent, title)).toHaveCount(1);
    // Due tomorrow, it is grouped under Coming up.
    await expect(
      parent.getByRole("list", { name: "Coming up" }).getByRole("link", { name: title }),
    ).toBeVisible();
    await expect(taskCard(parent, title)).toContainText("Every day");
  });

  await test.step("undoing it takes the unchanged copy back", async () => {
    await chooseTab(parent, "Completed");
    await openTask(parent, title);
    await chooseFromTaskMenu(parent, "Undo done");
    await expect(parent.getByRole("button", { name: "Mark done" })).toBeVisible();
    await openAll();
    await expect(taskCard(parent, title)).toHaveCount(1);
    await expect(
      parent.getByRole("list", { name: "Today" }).getByRole("link", { name: title }),
    ).toBeVisible();
  });

  await test.step("deleting the whole series leaves no copy open, and the done one in Completed", async () => {
    await openTask(parent, title);
    await markDone();
    await openAll();
    await openTask(parent, title);
    await expect(
      parent.getByRole("region", { name: "Details" }).getByText(dueDay(tomorrow, today)),
    ).toBeVisible();
    await expect(parent.getByText("Every day")).toBeVisible();
    await chooseFromTaskMenu(parent, "Delete");
    const dialog = parent.getByRole("dialog", { name: "Delete this repeating task?" });
    await dialog.getByRole("button", { name: "The whole series" }).click();
    await expect(parent).toHaveURL(/\/tasks$/);
    await chooseTab(parent, "All");
    await expect(taskCard(parent, title)).toHaveCount(0);
    await chooseTab(parent, "Completed");
    await expect(taskCard(parent, title)).toHaveCount(1);
  });
});
