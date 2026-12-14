import { expect, test } from "./support/test.ts";
import {
  conversationAction,
  conversationLink,
  createPrivateRoom,
  expectComposerInView,
  GENERAL,
  messageAction,
  messageItem,
  openChat,
  openConversation,
  postMessage,
} from "./support/chat.ts";
import { signedInFamily } from "./support/family.ts";
import { ORIGIN } from "./support/instance.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { displayNameOf, openLive, unique } from "./support/shopping-list.ts";

test("a message in General shows live on another member's screen, then its edit and its deletion", async ({
  browser,
}) => {
  const [anna, ben] = await signedInFamily(browser, [{ role: "parent" }, { role: "child" }]);
  const annaName = await displayNameOf(anna);
  const text = unique("Obiad o 18");
  const edited = unique("Obiad o 19");

  await openChat(anna);
  await openChat(ben);
  await openConversation(anna, GENERAL);
  await openConversation(ben, GENERAL);

  await test.step("A posts, and B sees it without a reload", async () => {
    await expectComposerInView(anna);
    await postMessage(anna, text);
    await expectComposerInView(anna);
    await expect(messageItem(ben, text)).toBeVisible();
    // B sees who wrote it.
    await expect(messageItem(ben, text)).toContainText(annaName);
    await expectTouchFriendly(ben);
  });

  await test.step("A edits it, and B sees the new text marked edited", async () => {
    await messageAction(anna, text, "Edytuj");
    const editor = anna.getByRole("textbox", { name: "Popraw wiadomość" });
    await editor.fill(edited);
    await anna.getByRole("button", { name: "Zapisz", exact: true }).click();
    await expect(messageItem(anna, edited)).toContainText("edytowano");

    await expect(messageItem(ben, edited)).toContainText("edytowano");
    await expect(messageItem(ben, text)).toHaveCount(0);
  });

  await test.step("A deletes it once they confirm, and B sees Message deleted in its place", async () => {
    await messageAction(anna, edited, "Usuń");
    const dialog = anna.getByRole("dialog", { name: "Usunąć tę wiadomość?" });
    await expect(dialog).toBeVisible();
    await expectTouchFriendly(anna);
    await dialog.getByRole("button", { name: "Usuń", exact: true }).click();
    await expect(dialog).toBeHidden();

    await expect(messageItem(ben, edited)).toHaveCount(0);
    // A posted nothing else, so their one message on B's screen is the one deleted.
    const annasMessage = messageItem(ben, annaName);
    await expect(annasMessage).toHaveCount(1);
    await expect(annasMessage).toContainText("Wiadomość usunięta");
    await expect(annasMessage).not.toContainText("edytowano");
  });
});

test("a private room is hidden from a Parent outside it, shows to them live once added, and hides again when they leave", async ({
  browser,
}) => {
  const [anna, ben, cara] = await signedInFamily(browser, [
    { role: "parent" },
    { role: "child" },
    { role: "parent" },
  ]);
  const benName = await displayNameOf(ben);
  const caraName = await displayNameOf(cara);
  const room = unique("Prezent dla taty");
  const caraRoom = await cara.context().newPage();
  let roomId = "";

  await openChat(cara);

  await test.step("A makes a private room with B, which B sees", async () => {
    await openChat(anna);
    roomId = await createPrivateRoom(anna, room, [benName]);
    await postMessage(anna, unique("Co kupujemy?"));

    await openChat(ben);
    await expect(conversationLink(ben, room)).toBeVisible();
  });

  await test.step("C, a Parent outside it, neither sees it listed nor opens it by its address", async () => {
    await expect(conversationLink(cara, GENERAL)).toBeVisible();
    await expect(conversationLink(cara, room)).toHaveCount(0);
    await caraRoom.goto(`/chat/${roomId}`);
    // The app's queries try a failed read three more times, a second, two and four apart.
    await expect(
      caraRoom.getByRole("heading", { name: "Ta rozmowa nie jest już dostępna" }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(caraRoom.getByRole("textbox", { name: "Wiadomość" })).toHaveCount(0);
    await caraRoom.close();
  });

  await test.step("A adds C, and the room shows on C's list without a reload", async () => {
    await conversationAction(anna, "Członkowie");
    const drawer = anna.getByRole("dialog", { name: "Członkowie" });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText("2 osoby")).toBeVisible();
    await drawer.getByRole("checkbox", { name: caraName, exact: true }).check();
    await drawer.getByRole("button", { name: "Dodaj", exact: true }).click();
    await expect(drawer.getByText("3 osoby")).toBeVisible();
    await anna.keyboard.press("Escape");
    await expect(drawer).toBeHidden();

    await expect(conversationLink(cara, room)).toBeVisible();
  });

  await test.step("C opens it and leaves it, and it is gone from C's list", async () => {
    await openConversation(cara, room);
    await conversationAction(cara, "Opuść");
    const dialog = cara.getByRole("dialog", { name: "Opuścić ten pokój?" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Opuść", exact: true }).click();

    await expect(cara).toHaveURL(`${ORIGIN}/chat`);
    await expect(conversationLink(cara, GENERAL)).toBeVisible();
    await expect(conversationLink(cara, room)).toHaveCount(0);
    // The others are still in it.
    await expect(conversationLink(ben, room)).toBeVisible();
  });

  await test.step("its address shows C it is no longer available", async () => {
    await openLive(cara, `/chat/${roomId}`);
    await expect(
      cara.getByRole("heading", { name: "Ta rozmowa nie jest już dostępna" }),
    ).toBeVisible({ timeout: 15_000 });
  });
});
