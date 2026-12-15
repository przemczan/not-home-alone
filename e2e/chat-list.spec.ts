import { expect, test } from "./support/test.ts";
import {
  composerOf,
  conversationHeading,
  conversationLink,
  conversationsList,
  GENERAL,
  makeRoom,
  openChat,
  openConversation,
  personEntry,
  postMessage,
  showList,
} from "./support/chat.ts";
import { signedInFamily } from "./support/family.ts";
import { ORIGIN } from "./support/instance.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { displayNameOf, unique } from "./support/shopping-list.ts";

test("one click on a person opens a direct message, which shows live in their list with its unread count", async ({
  browser,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "The list sits beside the conversation from 768px",
  );
  const [anna, ben] = await signedInFamily(browser, [{ role: "parent" }, { role: "child" }]);
  const annaName = await displayNameOf(anna);
  const benName = await displayNameOf(ben);
  const text = unique("Masz chwilę?");

  await openChat(anna);
  await openChat(ben);
  // Neither has a direct message with the other yet: each is a button that makes it.
  await expect(personEntry(ben, annaName).getByRole("button")).toBeVisible();

  await test.step("A clicks B, and the direct message opens beside the list, with no dialog", async () => {
    await personEntry(anna, benName).click();
    await expect(conversationHeading(anna, benName)).toBeVisible();
    await expect(anna).toHaveURL(new RegExp(`^${ORIGIN}/chat/[^/]+$`));
    await expect(anna.getByText(`Przywitaj się z: ${benName}`)).toBeVisible();
    await expect(anna.getByRole("dialog")).toHaveCount(0);
    await expect(conversationLink(anna, benName)).toHaveAttribute("aria-current", "page");
  });

  await test.step("B's list links to it without a reload, and counts A's message as unread", async () => {
    const direct = conversationLink(ben, annaName);
    await expect(direct).toBeVisible();
    await postMessage(anna, text);
    await expect(direct).toHaveAccessibleName(/1 nieprzeczytana wiadomość$/);

    await direct.click();
    await expect(conversationHeading(ben, annaName)).toBeVisible();
    await expect(direct).not.toHaveAccessibleName(/nieprzeczytan/);
  });
});

test("on a phone the list is a screen of its own, and a conversation opens full screen with a way back", async ({
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "The list → conversation flow is a phone's");
  const [anna] = await signedInFamily(browser, [{ role: "parent" }]);
  const bottomBar = anna.getByRole("navigation", { name: "Główne" });

  await openChat(anna);
  await expect(bottomBar).toBeVisible();
  await expectTouchFriendly(anna);

  await openConversation(anna, GENERAL);
  await expect(conversationsList(anna)).toBeHidden();
  await expect(bottomBar).toHaveCount(0);
  await expect(composerOf(anna)).toBeVisible();
  await expectTouchFriendly(anna);

  await anna.getByRole("link", { name: "Wszystkie rozmowy" }).click();
  await expect(anna).toHaveURL(`${ORIGIN}/chat`);
  await expect(conversationLink(anna, GENERAL)).toBeVisible();
  await expect(bottomBar).toBeVisible();
});

test("each conversation keeps its own draft, and switching keeps the list as it was", async ({
  browser,
}) => {
  const [anna] = await signedInFamily(browser, [{ role: "parent" }]);
  const room = unique("Zakupy");
  const generalDraft = unique("Kupić chleb");
  const roomDraft = unique("I mleko");
  await makeRoom(anna, room);

  await openChat(anna);
  // Marks the list, to tell it is the same one, not loaded again, after each switch.
  await conversationsList(anna).evaluate((list) => {
    list.setAttribute("data-e2e-kept", "");
  });

  await openConversation(anna, GENERAL);
  await composerOf(anna).fill(generalDraft);

  await openConversation(anna, room);
  await expect(composerOf(anna)).toHaveValue("");
  await composerOf(anna).fill(roomDraft);

  await openConversation(anna, GENERAL);
  await expect(composerOf(anna)).toHaveValue(generalDraft);
  await openConversation(anna, room);
  await expect(composerOf(anna)).toHaveValue(roomDraft);

  await showList(anna);
  await expect(conversationsList(anna)).toHaveAttribute("data-e2e-kept", "");
});
