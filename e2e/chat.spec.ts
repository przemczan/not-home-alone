import { expect, test } from "./support/test.ts";
import {
  composerOf,
  conversationAction,
  conversationLink,
  createPrivateRoom,
  expectComposerInView,
  GENERAL,
  mentionMember,
  messageAction,
  messageItem,
  openChat,
  openConversation,
  openPins,
  pinnedBar,
  postMessage,
  reactionChip,
  reactTo,
  typingLine,
} from "./support/chat.ts";
import { signedInFamily } from "./support/family.ts";
import { apiHeaders, ORIGIN } from "./support/instance.ts";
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
    const editor = anna.getByRole("combobox", { name: "Popraw wiadomość" });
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
    await expect(caraRoom.getByRole("combobox", { name: "Wiadomość" })).toHaveCount(0);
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

test("a member's typing, a reply and a mention show live on the other member's screen", async ({
  browser,
}) => {
  const [anna, ben] = await signedInFamily(browser, [{ role: "parent" }, { role: "child" }]);
  const benName = await displayNameOf(ben);
  const room = unique("Wakacje");
  const question = unique("Gdzie jedziemy?");
  const answer = unique("Nad morze");
  const reminder = unique("weź krem");

  await openChat(anna);
  await createPrivateRoom(anna, room, [benName]);
  await postMessage(anna, unique("Planujemy wyjazd"));
  await openChat(ben);
  await openConversation(ben, room);

  await test.step("B types, and A sees B is typing until B's message arrives", async () => {
    await expect(typingLine(anna)).toHaveText("");
    await composerOf(ben).pressSequentially("Gdzie");
    await expect(typingLine(anna)).toHaveText(`${benName} pisze…`);
    // B never sees their own typing.
    await expect(typingLine(ben)).toHaveText("");

    await composerOf(ben).fill(question);
    await composerOf(ben).press("Enter");
    await expect(messageItem(anna, question)).toBeVisible();
    // Gone with the message, well before the 5 seconds a typing event shows for.
    await expect(typingLine(anna)).toHaveText("", { timeout: 3_000 });
  });

  await test.step("A replies to it, and B sees the quote of their message live", async () => {
    await messageAction(anna, question, "Odpowiedz");
    const replyBar = anna.getByRole("group", { name: `Odpowiedź do: ${benName}` });
    await expect(replyBar).toContainText(question);
    await postMessage(anna, answer);
    await expect(replyBar).toBeHidden();

    const quote = messageItem(ben, answer).getByRole("button", {
      name: `Przejdź do wiadomości od: ${benName}`,
    });
    await expect(quote).toContainText(question);
  });

  await test.step("A mentions B through the list of members, and both see the mention", async () => {
    await composerOf(anna).fill("Pakuj się, ");
    await mentionMember(anna, benName.slice(0, 4), benName);
    await composerOf(anna).pressSequentially(reminder);
    await composerOf(anna).press("Enter");
    await expect(composerOf(anna)).toHaveValue("");

    await expect(messageItem(anna, reminder)).toContainText(`Pakuj się, @${benName} ${reminder}`);
    await expect(messageItem(ben, reminder)).toContainText(`Pakuj się, @${benName} ${reminder}`);
  });
});

test("reactions and pins in a private room show live to its members, and nothing of it to a Parent outside it", async ({
  browser,
}) => {
  const [anna, ben, cara] = await signedInFamily(browser, [
    { role: "parent" },
    { role: "child" },
    { role: "parent" },
  ]);
  const annaName = await displayNameOf(anna);
  const benName = await displayNameOf(ben);
  const room = unique("Wycieczka");
  const tickets = unique("Bilety kupione");
  const hotel = unique("Hotel zarezerwowany");

  await openChat(anna);
  const roomId = await createPrivateRoom(anna, room, [benName]);
  await postMessage(anna, tickets);
  await postMessage(anna, hotel);
  await openChat(ben);
  await openConversation(ben, room);

  await test.step("B reacts with a quick reaction and one from More reactions, and A sees them live", async () => {
    await reactTo(ben, tickets, "Kciuk w górę");
    const thumbs = reactionChip(anna, tickets, `Kciuk w górę: ${benName}`);
    await expect(thumbs).toContainText("👍1");
    await expect(thumbs).toHaveAttribute("aria-pressed", "false");

    await reactTo(ben, tickets, "Pizza", { more: true });
    await expect(reactionChip(anna, tickets, `Pizza: ${benName}`)).toContainText("🍕1");

    // A adds theirs, and B's count goes to two, B's own still pressed.
    await thumbs.click();
    await expect(reactionChip(anna, tickets, `Kciuk w górę: ${benName} i ty`)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const benThumbs = reactionChip(ben, tickets, `Kciuk w górę: ty i ${annaName}`);
    await expect(benThumbs).toContainText("👍2");
    await expect(benThumbs).toHaveAttribute("aria-pressed", "true");
  });

  await test.step("A pins two messages, and B sees them in the pinned bar and its drawer live", async () => {
    await messageAction(anna, tickets, "Przypnij");
    await messageAction(anna, hotel, "Przypnij");

    await expect(pinnedBar(ben)).toHaveAccessibleName("2 przypięte wiadomości");
    await expect(messageItem(ben, tickets).getByRole("img", { name: "Przypięta" })).toBeVisible();
    await expect(messageItem(ben, hotel).getByRole("img", { name: "Przypięta" })).toBeVisible();

    const drawer = await openPins(ben);
    const pins = drawer.getByRole("listitem");
    await expect(pins).toHaveCount(2);
    await expect(pins.filter({ hasText: tickets })).toContainText(annaName);
    await expect(pins.filter({ hasText: hotel })).toContainText(annaName);

    // A unpins one, and it leaves B's open drawer.
    await messageAction(anna, hotel, "Odepnij");
    await expect(pins).toHaveCount(1);
    await expect(pins.filter({ hasText: hotel })).toHaveCount(0);
    await ben.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    // The open drawer hides the page behind it from assistive technology, the bar too.
    await expect(pinnedBar(ben)).toHaveAccessibleName("1 przypięta wiadomość");
    await expect(messageItem(ben, hotel).getByRole("img", { name: "Przypięta" })).toHaveCount(0);
  });

  await test.step("C, a Parent outside the room, sees neither it, its pins nor its typing", async () => {
    await openChat(cara);
    await expect(conversationLink(cara, room)).toHaveCount(0);

    const pins = await cara.request.get(`/api/v1/chat/conversations/${roomId}/pins`);
    expect(pins.status(), "reading the room's pins").toBe(404);
    const typing = await cara.request.post(`/api/v1/chat/conversations/${roomId}/typing`, {
      headers: apiHeaders,
    });
    expect(typing.status(), "typing in the room").toBe(404);

    // B types in the room meanwhile, which C's screen shows nothing of.
    await composerOf(ben).pressSequentially("Super");
    await expect(typingLine(anna)).toHaveText(`${benName} pisze…`);
    await cara.goto(`/chat/${roomId}`);
    // The app's queries try a failed read three more times, a second, two and four apart.
    await expect(
      cara.getByRole("heading", { name: "Ta rozmowa nie jest już dostępna" }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(pinnedBar(cara)).toHaveCount(0);
    await expect(typingLine(cara)).toHaveCount(0);
    await expect(cara.getByText(tickets)).toHaveCount(0);
    await composerOf(ben).fill("");
  });

  await test.step("A unpins the last from the drawer, and B's pinned bar goes", async () => {
    const drawer = await openPins(anna);
    await drawer
      .getByRole("listitem")
      .filter({ hasText: tickets })
      .getByRole("button", { name: "Odepnij" })
      .click();
    await expect(drawer.getByText("Nie ma przypiętych wiadomości.")).toBeVisible();
    await anna.keyboard.press("Escape");
    await expect(drawer).toBeHidden();

    await expect(pinnedBar(ben)).toHaveCount(0);
    await expect(messageItem(ben, tickets).getByRole("img", { name: "Przypięta" })).toHaveCount(0);
  });
});
