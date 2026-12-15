import { expect, test } from "./support/test.ts";
import {
  conversationHeading,
  conversationLink,
  messageItem,
  openChat,
  openConversation,
  openDirectMessage,
  postMessage,
  showList,
} from "./support/chat.ts";
import { signedInFamily } from "./support/family.ts";
import { isPhone } from "./support/layout.ts";
import { memberIdOf } from "./support/notifications.ts";
import { displayNameOf, openLive, unique } from "./support/shopping-list.ts";

test("a direct message shows as unread to its reader, clears once they read it, and shows the writer who saw it", async ({
  browser,
}) => {
  const [anna, ben, cara] = await signedInFamily(browser, [
    { role: "parent" },
    { role: "child" },
    { role: "parent" },
  ]);
  const annaName = await displayNameOf(anna);
  const benName = await displayNameOf(ben);
  const text = unique("Odbiorę cię o 16");
  const directId = await openDirectMessage(anna, await memberIdOf(ben));

  // The Chat entry: in the bottom bar on a phone, the side bar from 768px; named by its count.
  const chatEntry = ben.getByRole("navigation", { name: "Główne" }).getByRole("link", {
    name: /^Czat/,
  });
  const bell = ben.getByRole("link", { name: /^Powiadomienia/ });
  const direct = conversationLink(ben, annaName);

  await openChat(ben);
  await expect(chatEntry).toHaveAccessibleName("Czat");
  await expect(bell).toHaveAccessibleName("Powiadomienia");

  await test.step("A posts in the direct message, and B sees the Chat badge, its count and the bell live", async () => {
    await openLive(anna, `/chat/${directId}`);
    await expect(conversationHeading(anna, benName)).toBeVisible();
    await postMessage(anna, text);

    await expect(chatEntry).toHaveAccessibleName(/^Czat\s*Nieprzeczytane: 1$/);
    await expect(direct).toHaveAccessibleName(/1 nieprzeczytana wiadomość$/);
    await expect(bell).toHaveAccessibleName("Powiadomienia, 1 nieprzeczytane");
  });

  await test.step("B opens it: New messages shows above it, and the badge, the count and the bell clear", async () => {
    await openConversation(ben, annaName);
    const line = ben.getByRole("separator", { name: "Nowe wiadomości" });
    await expect(line).toBeVisible();
    // The line heads the group of messages it marks.
    await expect(line.locator("xpath=following-sibling::ol[1]")).toContainText(text);

    // On a phone the conversation hides the bottom bar and the bell; from 768px they stay.
    if (!isPhone(ben)) {
      await expect(chatEntry).toHaveAccessibleName("Czat");
      await expect(bell).toHaveAccessibleName("Powiadomienia");
    }
    // The line stays while B is in the conversation, though it is read now.
    await expect(line).toBeVisible();

    await showList(ben);
    await expect(direct).toBeVisible();
    await expect(direct).not.toHaveAccessibleName(/nieprzeczytan/);
    await expect(chatEntry).toHaveAccessibleName("Czat");
    await expect(bell).toHaveAccessibleName("Powiadomienia");
  });

  await test.step("A sees B's avatar under the message, live", async () => {
    await expect(
      messageItem(anna, text).getByRole("img", { name: `Widziane przez: ${benName}` }),
    ).toBeVisible();
  });

  await test.step("C, a Parent outside the direct message, can't read its read positions", async () => {
    const positions = await cara.request.get(
      `/api/v1/chat/conversations/${directId}/read-positions`,
    );
    expect(positions.status(), "reading the direct message's read positions").toBe(404);
  });
});
