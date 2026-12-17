import { expect, type Locator, type Page } from "@playwright/test";
import { apiHeaders } from "./instance.ts";
import { isPhone } from "./layout.ts";
import { openLive } from "./shopping-list.ts";

/** General's name, as every member's list and its screen show it. */
export const GENERAL = "Ogólny";

/**
 * Chat's rooms and people: beside the conversation from 768px, the whole screen at `/chat` on a
 * phone.
 */
export function conversationsList(page: Page): Locator {
  return page.getByRole("navigation", { name: "Czat" });
}

/**
 * A room, or a person the member has a direct message with, in the list: a link named by what it
 * is and its name, then its unread count, so it is found by its name alone.
 */
export function conversationLink(page: Page, name: string): Locator {
  return conversationsList(page).getByRole("link", { name });
}

/**
 * A person under People, by their name: a link to the direct message with them once there is
 * one, a button that makes it until then.
 */
export function personEntry(page: Page, name: string): Locator {
  return conversationsList(page)
    .getByRole("region", { name: "Osoby" })
    .getByRole("listitem")
    .filter({ hasText: name });
}

/** The open conversation's name, at the head of its header. */
export function conversationHeading(page: Page, name: string): Locator {
  return page.getByRole("heading", { level: 2, name, exact: true });
}

/** What a conversation the member can't see, or no longer sees, shows in its place. */
export function noLongerAvailable(page: Page): Locator {
  return page.getByText("Ta rozmowa nie jest już dostępna");
}

/** Opens the chat screen, and waits until its list is there and its live updates are subscribed. */
export async function openChat(page: Page): Promise<void> {
  await openLive(page, "/chat");
  await expect(page.getByRole("heading", { level: 1, name: "Czat" })).toBeVisible();
  await expect(conversationLink(page, GENERAL)).toBeVisible();
}

/**
 * Opens a conversation from the list by its name, and waits for its heading. On a phone the list
 * is a screen of its own, which it goes back to first.
 */
export async function openConversation(page: Page, name: string): Promise<void> {
  await showList(page);
  await conversationLink(page, name).click();
  await expect(conversationHeading(page, name)).toBeVisible();
}

/**
 * Shows the list of conversations: on a phone, through the back arrow of the conversation open,
 * if any; from 768px it is always beside it.
 */
export async function showList(page: Page): Promise<void> {
  if (!isPhone(page) || (await conversationsList(page).isVisible())) return;
  await page.getByRole("link", { name: "Wszystkie rozmowy" }).click();
  await expect(conversationsList(page)).toBeVisible();
}

/** The open conversation's composer: a box with @mentions, so a combobox. */
export function composerOf(page: Page): Locator {
  return page.getByRole("combobox", { name: "Wiadomość" });
}

/** The line above the composer saying who is typing; there, empty, while nobody is. */
export function typingLine(page: Page): Locator {
  return page.locator('p[aria-live="polite"]');
}

/** Writes a message in the open conversation and sends it with Enter, as a member would. */
export async function postMessage(page: Page, text: string): Promise<void> {
  const composer = composerOf(page);
  await composer.fill(text);
  await composer.press("Enter");
  await expect(composer).toHaveValue("");
  await expect(messageItem(page, text)).toBeVisible();
}

/**
 * Checks the composer shows whole, as the conversation scrolls to it when it opens and after the
 * member's own post. On a phone the conversation has the screen to itself, the bottom bar hidden.
 */
export async function expectComposerInView(page: Page): Promise<void> {
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error("The page has no fixed viewport");
  const composer = composerOf(page);
  await expect
    .poll(async () => {
      const box = await composer.boundingBox();
      return box !== null && box.y >= 0 && box.y + box.height <= viewport.height;
    })
    .toBe(true);
  if (isPhone(page)) {
    // On a phone the main navigation is the bottom bar; from 768px it is the side bar.
    await expect(page.getByRole("navigation", { name: "Główne" })).toHaveCount(0);
  }
}

/**
 * A message of the open conversation: the item holding its text, or any other text of it, in its
 * day's ordered list, so neither the list of conversations nor the composer's files match.
 */
export function messageItem(page: Page, text: string): Locator {
  return page.getByRole("region").locator("ol > li").filter({ hasText: text });
}

/**
 * Points at a message, which shows its toolbar floating over it while the mouse is there, from
 * 768px.
 */
async function pointAt(page: Page, text: string): Promise<Locator> {
  const item = messageItem(page, text);
  await item.hover();
  return item;
}

/**
 * Opens a message's actions on a phone the way a finger does: it rests on the text past the long
 * press's half a second, through the browser's own touch input. Answers the sheet.
 */
async function longPress(page: Page, text: string): Promise<Locator> {
  const box = await messageItem(page, text).getByText(text).first().boundingBox();
  if (box === null) throw new Error(`The message "${text}" isn't shown`);
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const touch = await page.context().newCDPSession(page);
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  await page.waitForTimeout(700);
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await touch.detach();
  const sheet = page.getByRole("dialog", { name: "Działania na wiadomości" });
  await expect(sheet).toBeVisible();
  return sheet;
}

/** The actions with a button of their own on a message's toolbar from 768px, not in its menu. */
const toolbarActions: ReadonlySet<string> = new Set(["Odpowiedz"]);

/**
 * Picks one of a message's actions, by its label: from its toolbar from 768px, Reply as a button of
 * its own and the others from its menu; from the sheet a long press opens on a phone.
 */
export async function messageAction(page: Page, text: string, action: string): Promise<void> {
  if (isPhone(page)) {
    const sheet = await longPress(page, text);
    await sheet.getByRole("button", { name: action, exact: true }).click();
    return;
  }
  const item = await pointAt(page, text);
  if (toolbarActions.has(action)) {
    await item.getByRole("button", { name: action, exact: true }).click();
    return;
  }
  await item.getByRole("button", { name: "Działania na wiadomości" }).click();
  await page.getByRole("menuitem", { name: action }).click();
}

/**
 * Writes `@` and the first letters of a member's name in the composer, after what it holds, and
 * picks them from the list of members it opens; the box then holds `@Name `.
 */
export async function mentionMember(page: Page, letters: string, name: string): Promise<void> {
  const composer = composerOf(page);
  await composer.press("End");
  await composer.pressSequentially(`@${letters}`);
  const list = page.getByRole("listbox", { name: "Członkowie" });
  await expect(list).toBeVisible();
  await list.getByRole("option", { name, exact: true }).click();
  await expect(list).toBeHidden();
  await expect(composer).toHaveValue(new RegExp(`@${name} $`));
}

/**
 * Reacts to a message with an emoji, by its name, through Add reaction, or a phone's long press:
 * one of the quick reactions, or, with `more`, one of the fuller set under More reactions.
 */
export async function reactTo(
  page: Page,
  text: string,
  emojiName: string,
  { more = false }: { readonly more?: boolean } = {},
): Promise<void> {
  // A popover by Add reaction from 768px; on a phone, in the sheet a long press opens.
  const sheet = isPhone(page) ? await longPress(page, text) : undefined;
  if (sheet === undefined) {
    const item = await pointAt(page, text);
    await item.getByRole("button", { name: "Dodaj reakcję" }).click();
  }
  const picker =
    sheet?.getByRole("group", { name: "Reakcje" }) ?? page.getByRole("dialog", { name: "Reakcje" });
  await expect(picker).toBeVisible();
  if (more) {
    await picker.getByRole("button", { name: "Więcej reakcji" }).click();
    await expect(picker.getByRole("heading", { name: "Na co dzień" })).toBeVisible();
  }
  await picker.getByRole("button", { name: emojiName, exact: true }).click();
  await expect(sheet ?? picker).toBeHidden();
}

/**
 * A message's chip for an emoji, under its content, named by the emoji and who reacted with it,
 * such as "Kciuk w górę: Ben i ty"; it shows the emoji and their count.
 */
export function reactionChip(page: Page, text: string, name: string | RegExp): Locator {
  return messageItem(page, text)
    .getByRole("group", { name: "Reakcje" })
    .getByRole("button", { name });
}

/** The button in the pinned bar under the conversation's header, "Przypięte: 2", opening its pins. */
export function pinnedBar(page: Page): Locator {
  return page.getByRole("button", { name: /^Przypięte: \d+$/ });
}

/** Opens the drawer of the conversation's pinned messages from its bar, and answers it. */
export async function openPins(page: Page): Promise<Locator> {
  await pinnedBar(page).click();
  const drawer = page.getByRole("dialog", { name: "Przypięte wiadomości" });
  await expect(drawer).toBeVisible();
  return drawer;
}

/**
 * Picks one of the open conversation's actions, by its label, from its header: a menu from 768px,
 * a sheet from the bottom on a phone.
 */
export async function conversationAction(page: Page, action: string): Promise<void> {
  await page.getByRole("button", { name: "Działania na rozmowie" }).click();
  if (isPhone(page)) {
    await page.getByRole("dialog").getByRole("button", { name: action, exact: true }).click();
  } else {
    await page.getByRole("menuitem", { name: action }).click();
  }
}

/**
 * Makes a private room from the list, through New room with Private room on, ticking the members
 * by their names; lands on the room, and answers its id.
 */
export async function createPrivateRoom(
  page: Page,
  name: string,
  memberNames: readonly string[],
): Promise<string> {
  await showList(page);
  await conversationsList(page).getByRole("button", { name: "Nowy pokój" }).click();
  const dialog = page.getByRole("dialog", { name: "Nowy pokój" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Nazwa", { exact: true }).fill(name);
  await dialog.getByRole("switch", { name: "Pokój prywatny" }).click();
  for (const memberName of memberNames) {
    await dialog.getByRole("checkbox", { name: memberName, exact: true }).check();
  }
  await dialog.getByRole("button", { name: "Utwórz" }).click();
  await expect(conversationHeading(page, name)).toBeVisible();
  await expect(page).toHaveURL(/\/chat\/[^/]+$/);
  return new URL(page.url()).pathname.split("/").at(-1) ?? "";
}

/**
 * General's id, through the API, as the page's member sees it: listing the conversations makes it
 * on first use.
 */
export async function generalId(page: Page): Promise<string> {
  const response = await page.request.get("/api/v1/chat/conversations");
  expect(response.status(), "listing the conversations").toBe(200);
  const answer: unknown = await response.json();
  if (typeof answer === "object" && answer !== null && "conversations" in answer) {
    const conversations: unknown = answer.conversations;
    if (Array.isArray(conversations)) {
      for (const conversation of conversations as unknown[]) {
        if (
          typeof conversation === "object" &&
          conversation !== null &&
          "kind" in conversation &&
          conversation.kind === "general" &&
          "id" in conversation &&
          typeof conversation.id === "string"
        ) {
          return conversation.id;
        }
      }
    }
  }
  throw new Error("The family has no General");
}

/** Makes a conversation through the API, as the page's member; answers its id. */
async function makeConversation(page: Page, path: string, data: object): Promise<string> {
  const response = await page.request.post(path, { headers: apiHeaders, data });
  expect([200, 201], `making a conversation at ${path}`).toContain(response.status());
  const conversation: unknown = await response.json();
  if (
    typeof conversation === "object" &&
    conversation !== null &&
    "id" in conversation &&
    typeof conversation.id === "string"
  ) {
    return conversation.id;
  }
  throw new Error("The conversation made has no id");
}

/** Makes a family room through the API, as the page's member; answers its id. */
export function makeRoom(page: Page, name: string): Promise<string> {
  return makeConversation(page, "/api/v1/chat/rooms", { name });
}

/** Makes a private room with the members besides the page's member, through the API; answers its id. */
export function makePrivateRoom(
  page: Page,
  name: string,
  memberIds: readonly string[],
): Promise<string> {
  return makeConversation(page, "/api/v1/chat/private-rooms", { name, memberIds });
}

/** Opens, or makes, the page's member's direct message with another, through the API; answers its id. */
export function openDirectMessage(page: Page, memberId: string): Promise<string> {
  return makeConversation(page, "/api/v1/chat/direct-messages", { memberId });
}

/** Posts a message in a conversation through the API, as the page's member; answers its id. */
export function postMessageThroughApi(
  page: Page,
  conversationId: string,
  text: string,
): Promise<string> {
  return postThroughApi(page, conversationId, { text });
}

/**
 * Posts a message with a link to another module's item in a conversation through the API, as the
 * page's member, with no text unless given; answers its id. The item must be one they may open.
 */
export function postLinkThroughApi(
  page: Page,
  conversationId: string,
  link: { readonly module: string; readonly itemId: string },
  text?: string,
): Promise<string> {
  return postThroughApi(page, conversationId, { link, ...(text === undefined ? {} : { text }) });
}

async function postThroughApi(page: Page, conversationId: string, data: object): Promise<string> {
  const response = await page.request.post(
    `/api/v1/chat/conversations/${conversationId}/messages`,
    { headers: apiHeaders, data },
  );
  expect(response.status(), "posting a message").toBe(201);
  const message: unknown = await response.json();
  if (typeof message === "object" && message !== null && "id" in message) {
    if (typeof message.id === "string") return message.id;
  }
  throw new Error("The message posted has no id");
}
