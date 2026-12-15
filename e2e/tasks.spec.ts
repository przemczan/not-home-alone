import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { displayNameOf, openLive, unique } from "./support/shopping-list.ts";
import {
  chooseFromTaskMenu,
  chooseTab,
  makeTask,
  openTask,
  openTasks,
  taskCard,
  useEnglish,
} from "./support/tasks.ts";

test("a Parent gives a Child a task, who sees it live, is notified, ticks a step and marks it done", async ({
  browser,
}) => {
  const [parent, child] = await signedInFamily(browser, [{ role: "parent" }, { role: "child" }]);
  await useEnglish(parent);
  await useEnglish(child);
  const parentName = await displayNameOf(parent);
  const childName = await displayNameOf(child);
  const title = unique("Tidy the room");
  const [first, second] = ["Make the bed", "Vacuum the floor"] as const;

  await openTasks(child);
  await openLive(parent, "/tasks");

  await test.step("the Child has no way to add a task", async () => {
    await expect(child.getByRole("link", { name: "New task" })).toHaveCount(0);
    // The header's, and an empty My tasks' own.
    await expect(parent.getByRole("link", { name: "New task" }).first()).toBeVisible();
  });

  await test.step("the Parent gives a task with two steps, which appears live for the Child", async () => {
    await makeTask(parent, { title, steps: [first, second], givenTo: childName });
    await expect(parent.getByText("0 of 2 steps")).toBeVisible();
    await parent.getByRole("link", { name: "All tasks" }).click();
    await chooseTab(parent, "Completed");
    await expect(
      child.getByRole("list", { name: "No due date" }).getByRole("link", { name: title }),
    ).toBeVisible();
  });

  await test.step("the Child is notified", async () => {
    const bell = child.getByRole("link", { name: /^Notifications/ });
    await expect(bell).toHaveAccessibleName("Notifications, 1 unread");
    await bell.click();
    const rows = child.getByRole("list", { name: "Notifications" }).getByRole("listitem");
    await expect(rows.first()).toContainText(`${parentName} gave you a task`);
    await expect(rows.first()).toContainText(title);
    await rows.first().getByRole("button").click();
    await expect(child).toHaveURL(/\/tasks\/[^/]+$/);
    await expect(child.getByRole("heading", { name: title, level: 1 })).toBeVisible();
  });

  await test.step("the Child ticks a step and marks the task done", async () => {
    await expect(child.getByText("0 of 2 steps")).toBeVisible();
    await child.getByRole("checkbox", { name: first, exact: true }).click();
    await expect(child.getByRole("checkbox", { name: first, exact: true })).toBeChecked();
    await expect(child.getByText("1 of 2 steps")).toBeVisible();
    await child.getByRole("button", { name: "Mark done" }).click();
    await expect(child.getByText(`${title} done.`)).toBeVisible();
    // The toast's Undo.
    await expect(child.getByRole("button", { name: "Undo" })).toBeVisible();
    await expect(child.getByText(`Done by ${childName}`)).toBeVisible();
    await expect(child.getByRole("button", { name: "Edit" })).toHaveCount(0);
    // The ⋯ menu holds Undo done alone: a Child with view deletes nothing.
    await child.getByRole("button", { name: "More for this task" }).click();
    await expect(child.getByRole("menuitem", { name: "Undo done" })).toBeVisible();
    await expect(child.getByRole("menuitem", { name: "Delete" })).toHaveCount(0);
    await child.keyboard.press("Escape");
  });

  await test.step("the Parent sees it live on the Completed tab", async () => {
    await expect(taskCard(parent, title)).toBeVisible();
    await openTask(parent, title);
    await expect(parent.getByText(`Done by ${childName}`)).toBeVisible();
  });
});

test("a private task is hidden from the family until its maker shares it", async ({ browser }) => {
  const [parent, child] = await signedInFamily(browser, [{ role: "parent" }, { role: "child" }]);
  await useEnglish(parent);
  await useEnglish(child);
  const title = unique("Plan a surprise");

  await openTasks(child);
  await chooseTab(child, "All");

  await test.step("the Parent makes a private task, which the Child doesn't see", async () => {
    await makeTask(parent, { title, private: true });
    await expect(parent.getByText("Private", { exact: true }).first()).toBeVisible();
    await parent.getByRole("link", { name: "All tasks" }).click();
    await chooseTab(parent, "All");
    await expect(taskCard(parent, title)).toBeVisible();
    await expect(taskCard(child, title)).toHaveCount(0);
  });

  await test.step("sharing it shows it live on the Child's All tab", async () => {
    await openTask(parent, title);
    await chooseFromTaskMenu(parent, "Share with the family");
    await expect(parent.getByText("Only you see this task.")).toHaveCount(0);
    await expect(taskCard(child, title)).toBeVisible();
  });
});
