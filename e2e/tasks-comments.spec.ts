import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { displayNameOf, openLive, unique } from "./support/shopping-list.ts";
import {
  commentRow,
  commentsSection,
  makeTask,
  sendComment,
  useEnglish,
  useLettersName,
} from "./support/tasks.ts";

test("a Parent mentions a Child in a task's comment, who is told, replies, and sees it go once deleted", async ({
  browser,
}) => {
  const [parent, child] = await signedInFamily(browser, [{ role: "parent" }, { role: "child" }]);
  await useEnglish(parent);
  await useEnglish(child);
  const childName = await useLettersName(child, "Kid");
  const parentName = await displayNameOf(parent);
  const title = unique("Walk the dog");
  const question = unique("can you walk him tonight?");
  const reply = unique("Yes, after dinner");
  let taskPath = "";

  await test.step("the Parent makes a task for anyone, and the Child opens it", async () => {
    await makeTask(parent, { title });
    taskPath = new URL(parent.url()).pathname;
    await openLive(parent, taskPath);
    await expect(commentsSection(parent)).toContainText("No comments yet.");

    await openLive(child, taskPath);
    await expect(child.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await expect(commentsSection(child)).toContainText("No comments yet.");
    await expect(child.getByRole("link", { name: /^Notifications/ })).toHaveAccessibleName(
      "Notifications",
    );
  });

  await test.step("the Parent comments, mentioning the Child", async () => {
    await sendComment(parent, {
      mention: { typed: childName.split(" ")[1]!.slice(0, 6), name: childName },
      text: question,
    });
    const sent = commentRow(parent, question);
    await expect(sent).toContainText(parentName);
    await expect(sent).toContainText(`@${childName} ${question}`);
  });

  await test.step("the comment shows on the Child's screen live, and their bell counts it", async () => {
    const shown = commentRow(child, question);
    await expect(shown).toContainText(`@${childName} ${question}`);
    // A Child deletes their own comments alone.
    await expect(shown.getByRole("button", { name: "Delete comment" })).toHaveCount(0);
    await expect(child.getByRole("link", { name: /^Notifications/ })).toHaveAccessibleName(
      "Notifications, 1 unread",
    );
  });

  await test.step("the Child opens the notification, which opens the task", async () => {
    await child.getByRole("link", { name: /^Notifications/ }).click();
    const row = child
      .getByRole("list", { name: "Notifications" })
      .getByRole("listitem")
      .filter({ hasText: title });
    await expect(row).toContainText(`${parentName} mentioned you`);
    await expect(row).toContainText(`In the task "${title}"`);
    await row.getByRole("button").click();
    await expect(child).toHaveURL(new RegExp(`${taskPath}$`));
    await expect(child.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await expect(commentRow(child, question)).toBeVisible();
  });

  await test.step("the Child replies, and the Parent sees it live", async () => {
    await sendComment(child, { text: reply });
    const mine = commentRow(child, reply);
    await expect(mine).toContainText(childName);
    await expect(mine.getByRole("button", { name: "Delete comment" })).toBeVisible();
    const replied = commentRow(parent, reply);
    await expect(replied).toContainText(childName);
    // Oldest first: the reply follows the question.
    await expect(commentsSection(parent).getByRole("listitem").last()).toContainText(reply);
  });

  await test.step("the Parent deletes their comment once they confirm, and it goes for the Child too", async () => {
    await commentRow(parent, question).getByRole("button", { name: "Delete comment" }).click();
    const dialog = parent.getByRole("dialog", { name: "Delete this comment?" });
    await dialog.getByRole("button", { name: "Delete the comment" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(commentRow(parent, question)).toHaveCount(0);
    await expect(commentRow(parent, reply)).toBeVisible();

    await expect(commentRow(child, question)).toHaveCount(0);
    await expect(commentRow(child, reply)).toBeVisible();
  });

  await test.step("the Child's notification of the mention is gone", async () => {
    await child.getByRole("link", { name: /^Notifications/ }).click();
    // The mention was the Child's one notification, so the list is empty once it is withdrawn.
    await expect(child.getByText("No notifications yet.", { exact: false })).toBeVisible();
    await expect(child.getByRole("list", { name: "Notifications" })).toHaveCount(0);
  });
});
