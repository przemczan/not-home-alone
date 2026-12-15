import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { displayNameOf, openLive, unique } from "./support/shopping-list.ts";
import {
  addPointsByHand,
  makeReward,
  openRewards,
  rewardsRow,
  useEnglish,
} from "./support/tasks.ts";

test("a Child buys a reward with their points, and a Parent gives one purchase and turns another down", async ({
  browser,
}) => {
  const [parent, child] = await signedInFamily(browser, [{ role: "parent" }, { role: "child" }]);
  await useEnglish(parent);
  await useEnglish(child);
  const childName = await displayNameOf(child);
  const reward = unique("Cinema trip");

  await test.step("the Parent makes a reward and adds points to the Child by hand", async () => {
    await makeReward(parent, { name: reward, cost: 15 });
    await expect(rewardsRow(parent, "Rewards", reward)).toContainText("15 points");
    await expect(rewardsRow(parent, "Rewards", reward)).not.toContainText("Off");
    await addPointsByHand(parent, { member: childName, points: 40, reason: "Pocket money" });
  });

  await test.step("the Child buys the reward, and their total drops", async () => {
    await openRewards(child);
    await expect(child.getByText("You have 40 points")).toBeVisible();
    await expect(child.getByRole("button", { name: "New reward" })).toHaveCount(0);
    await expect(child.getByRole("heading", { name: "Waiting to hand over" })).toHaveCount(0);
    await rewardsRow(child, "Rewards", reward).getByRole("button", { name: "Buy" }).click();
    const dialog = child.getByRole("dialog", { name: `Buy ${reward}?` });
    await expect(dialog).toContainText("It costs 15 points");
    await dialog.getByRole("button", { name: "Buy for 15 points" }).click();
    await expect(dialog).toHaveCount(0);

    await expect(child.getByText("You have 25 points")).toBeVisible();
    const bought = rewardsRow(child, "My purchases", reward);
    await expect(bought).toHaveCount(1);
    await expect(bought).toContainText("Waiting");
    await expect(bought).toContainText("15 points");
  });

  await test.step("the Parent is notified and marks the purchase given", async () => {
    await parent.goto("/tasks");
    await parent.getByRole("link", { name: /^Notifications/ }).click();
    // Every Parent of the shared family hears of every Child's purchase, so the row is found by name.
    const row = parent
      .getByRole("list", { name: "Notifications" })
      .getByRole("listitem")
      .filter({ hasText: reward });
    await expect(row).toContainText(`${childName} bought a reward`);
    await expect(row).toContainText(`${reward} is waiting for you to hand it over, for 15 points`);
    await row.getByRole("button").click();
    await expect(parent).toHaveURL(/\/rewards$/);
    await expect(parent.getByRole("heading", { name: "Rewards", level: 1 })).toBeVisible();

    const waiting = rewardsRow(parent, "Waiting to hand over", reward);
    await expect(waiting).toContainText(childName);
    await expect(waiting).toContainText("15 points");
    await waiting.getByRole("button", { name: "Mark given" }).click();
    const give = parent.getByRole("dialog", { name: "Mark the reward given?" });
    await give.getByRole("button", { name: "Mark given" }).click();
    await expect(parent.getByText(`${reward} marked given.`)).toBeVisible();
    await expect(waiting).toHaveCount(0);
  });

  await test.step("the Child sees the purchase given, live", async () => {
    await expect(rewardsRow(child, "My purchases", reward)).toContainText("Given");
    await expect(child.getByText("You have 25 points")).toBeVisible();
  });

  await test.step("a second purchase is turned down, and the points come back", async () => {
    await openRewards(parent);
    await rewardsRow(child, "Rewards", reward).getByRole("button", { name: "Buy" }).click();
    const dialog = child.getByRole("dialog", { name: `Buy ${reward}?` });
    await dialog.getByRole("button", { name: "Buy for 15 points" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(child.getByText("You have 10 points")).toBeVisible();
    // Newest first: the second purchase leads the Child's list.
    const latest = rewardsRow(child, "My purchases", reward).first();
    await expect(latest).toContainText("Waiting");

    const waiting = rewardsRow(parent, "Waiting to hand over", reward);
    await expect(waiting).toContainText(childName);
    await waiting.getByRole("button", { name: "Turn down" }).click();
    const turnDown = parent.getByRole("dialog", { name: "Turn down the purchase?" });
    await turnDown.getByRole("button", { name: "Turn down" }).click();
    await expect(waiting).toHaveCount(0);

    await expect(latest).toContainText("Turned down");
    await expect(rewardsRow(child, "My purchases", reward).last()).toContainText("Given");
    await expect(child.getByText("You have 25 points")).toBeVisible();

    await openLive(child, "/rewards/points");
    const history = child.getByRole("list", { name: "History", exact: true }).getByRole("listitem");
    await expect(history.nth(0)).toContainText("Reward refunded");
    await expect(history.nth(0)).toContainText(reward);
    await expect(history.nth(0)).toContainText("+15 points");
    await expect(history.nth(1)).toContainText("Reward bought");
    await expect(history.nth(1)).toContainText("-15 points");
  });
});
