import type { Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { displayNameOf, openLive, unique } from "./support/shopping-list.ts";
import { chooseTab, makeTask, openTask, openTasks, taskCard, useEnglish } from "./support/tasks.ts";

/** A member's row of the Totals on the Points page. */
function totalOf(page: Page, name: string) {
  return page.getByRole("list", { name: "Totals" }).getByRole("listitem").filter({ hasText: name });
}

test("a Child's task with points waits for a Parent, who approves one, sends another back and adds points by hand", async ({
  browser,
}) => {
  const [parent, child] = await signedInFamily(browser, [{ role: "parent" }, { role: "child" }]);
  await useEnglish(parent);
  await useEnglish(child);
  const parentName = await displayNameOf(parent);
  const childName = await displayNameOf(child);
  const approved = unique("Clean the bathroom");
  const sentBack = unique("Wash the car");
  const reason = "The wheels are still muddy";

  await test.step("the Parent makes two tasks with points, given to the Child", async () => {
    await makeTask(parent, { title: approved, givenTo: childName, points: 10 });
    await expect(parent.getByText("10 points")).toBeVisible();
    await makeTask(parent, { title: sentBack, givenTo: childName, points: 5 });
  });

  await test.step("the Child marks the first done, and it waits for approval", async () => {
    await openTasks(child);
    await openTask(child, approved);
    await child.getByRole("button", { name: "Done", exact: true }).click();
    await expect(child.getByText("Waiting for approval")).toBeVisible();
    await expect(
      child.getByText(`Done by ${childName}, waiting for a Parent's approval`),
    ).toBeVisible();
    await expect(child.getByRole("button", { name: "Undo" })).toBeVisible();
    await expect(child.getByRole("button", { name: "Approve" })).toHaveCount(0);
    await expect(child.getByRole("button", { name: "Send back" })).toHaveCount(0);
    await child.getByRole("link", { name: "All tasks" }).click();
    await expect(taskCard(child, approved)).toContainText("Waiting for approval");
  });

  await test.step("the Child's total is 0 on the Points page", async () => {
    await openLive(child, "/rewards/points");
    await expect(child.getByRole("heading", { name: "Points", level: 1 })).toBeVisible();
    await expect(totalOf(child, childName)).toContainText("0 points");
    await expect(child.getByText("No points yet.")).toBeVisible();
    await expect(child.getByRole("button", { name: "Add or take away points" })).toHaveCount(0);
  });

  await test.step("the Parent is notified, approves it, and the Child's total rises live", async () => {
    await parent.goto("/tasks");
    await parent.getByRole("link", { name: /^Notifications/ }).click();
    // Every Parent of the shared family hears of every Child's task, so the row is found by title.
    const row = parent
      .getByRole("list", { name: "Notifications" })
      .getByRole("listitem")
      .filter({ hasText: approved });
    await expect(row).toContainText(`${childName} finished a task`);
    await expect(row).toContainText(`${approved} is waiting for your approval, for 10 points`);
    await row.getByRole("button").click();
    await expect(parent.getByRole("heading", { name: approved, level: 1 })).toBeVisible();
    await expect(parent.getByText("Waiting for approval")).toBeVisible();

    await parent.getByRole("button", { name: "Approve" }).click();
    await expect(parent.getByText(`Approved by ${parentName}`)).toBeVisible();
    await expect(parent.getByText("Waiting for approval")).toHaveCount(0);

    await expect(totalOf(child, childName)).toContainText("10 points");
    const history = child.getByRole("list", { name: "History" });
    await expect(history.getByRole("listitem").first()).toContainText("Task approved");
    await expect(history.getByRole("listitem").first()).toContainText(approved);
    await expect(history.getByRole("listitem").first()).toContainText("+10 points");
  });

  await test.step("the Parent sends the second back, and the Child sees why", async () => {
    await openTasks(child);
    await openTask(child, sentBack);
    await child.getByRole("button", { name: "Done", exact: true }).click();
    await expect(child.getByText("Waiting for approval")).toBeVisible();

    await openTasks(parent);
    await chooseTab(parent, "All");
    await parent
      .getByRole("radiogroup", { name: "Show" })
      .getByRole("radio", { name: "Waiting for approval" })
      .click();
    await expect(taskCard(parent, approved)).toHaveCount(0);
    await openTask(parent, sentBack);
    await parent.getByRole("button", { name: "Send back" }).click();
    const dialog = parent.getByRole("dialog", { name: "Send this task back?" });
    await dialog.getByLabel("Reason").fill(reason);
    await dialog.getByRole("button", { name: "Send back" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(parent.getByText(`${parentName} sent this task back`)).toBeVisible();

    await expect(child.getByText(`${parentName} sent this task back`)).toBeVisible();
    await expect(child.getByText(reason)).toBeVisible();
    await expect(child.getByText("Waiting for approval")).toHaveCount(0);
    await expect(child.getByRole("button", { name: "Done", exact: true })).toBeVisible();
  });

  await test.step("the Parent adds points by hand, which shows in the history", async () => {
    await openLive(parent, "/rewards/points");
    await expect(totalOf(parent, childName)).toContainText("10 points");
    await parent.getByLabel("Whose history").selectOption(childName);
    const history = parent.getByRole("list", { name: "History" });
    await expect(history.getByRole("listitem").first()).toContainText(approved);

    await parent.getByRole("button", { name: "Add or take away points" }).click();
    const dialog = parent.getByRole("dialog", { name: "Add or take away points" });
    await dialog.getByLabel("Points").fill("3");
    await dialog.getByLabel("Reason").fill("Extra help in the garden");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toHaveCount(0);

    const latest = history.getByRole("listitem").first();
    await expect(latest).toContainText("Changed by hand");
    await expect(latest).toContainText("Extra help in the garden");
    await expect(latest).toContainText("+3 points");
    await expect(latest).toContainText(parentName);
    await expect(totalOf(parent, childName)).toContainText("13 points");
  });
});
