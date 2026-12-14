import { expect, test } from "./support/test.ts";
import { makeEvent, thirdOfNextMonth } from "./support/calendar.ts";
import { signedInFamily } from "./support/family.ts";
import { displayNameOf, openLive, unique } from "./support/shopping-list.ts";
import {
  commentRow,
  commentsSection,
  sendComment,
  useEnglish,
  useLettersName,
} from "./support/tasks.ts";

test("a Parent mentions a Child in a repeating event's comment, who sees it live and is told, until it is deleted", async ({
  browser,
}) => {
  const [parent, child] = await signedInFamily(browser, [{ role: "parent" }, { role: "child" }]);
  await useEnglish(parent);
  await useEnglish(child);
  const childName = await useLettersName(child, "Kid");
  const parentName = await displayNameOf(parent);
  const title = unique("Swimming lesson");
  const question = unique("bring your goggles?");
  let eventPath = "";

  await test.step("the Parent makes a weekly event, and both open it", async () => {
    await makeEvent(parent, {
      title,
      startDate: await thirdOfNextMonth(parent),
      startTime: "17:00",
      repeat: "Weeks",
    });
    eventPath = new URL(parent.url()).pathname;
    await openLive(parent, eventPath);
    await expect(parent.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await expect(commentsSection(parent)).toContainText("No comments yet.");

    await openLive(child, eventPath);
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

  await test.step("the comment shows on the Child's page live, and their bell counts it", async () => {
    const shown = commentRow(child, question);
    await expect(shown).toContainText(parentName);
    await expect(shown).toContainText(`@${childName} ${question}`);
    // A Child deletes their own comments alone.
    await expect(shown.getByRole("button", { name: "Delete comment" })).toHaveCount(0);
    await expect(child.getByRole("link", { name: /^Notifications/ })).toHaveAccessibleName(
      "Notifications, 1 unread",
    );
  });

  await test.step("the Child's notification names the Parent and the event, and opens it", async () => {
    await child.getByRole("link", { name: /^Notifications/ }).click();
    const row = child
      .getByRole("list", { name: "Notifications" })
      .getByRole("listitem")
      .filter({ hasText: title });
    await expect(row).toContainText(`${parentName} mentioned you`);
    await expect(row).toContainText(`In the event "${title}"`);
    await row.getByRole("button").click();
    await expect(child).toHaveURL(new RegExp(`${eventPath}(\\?.*)?$`));
    await expect(child.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await expect(commentRow(child, question)).toBeVisible();
  });

  await test.step("the Parent deletes the comment once they confirm, and it goes for the Child too", async () => {
    await commentRow(parent, question).getByRole("button", { name: "Delete comment" }).click();
    const dialog = parent.getByRole("dialog", { name: "Delete this comment?" });
    await dialog.getByRole("button", { name: "Delete the comment" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(commentRow(parent, question)).toHaveCount(0);
    await expect(commentsSection(parent)).toContainText("No comments yet.");

    await expect(commentRow(child, question)).toHaveCount(0);
    await expect(commentsSection(child)).toContainText("No comments yet.");
  });

  await test.step("the Child's notification of the mention is gone", async () => {
    await expect(child.getByRole("link", { name: /^Notifications/ })).toHaveAccessibleName(
      "Notifications",
    );
    await child.getByRole("link", { name: /^Notifications/ }).click();
    // The mention was the Child's one notification, so the list is empty once it is withdrawn.
    await expect(child.getByText("No notifications yet.", { exact: false })).toBeVisible();
    await expect(child.getByRole("list", { name: "Notifications" })).toHaveCount(0);
  });
});
