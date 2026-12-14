import { expect, type Locator, type Page } from "@playwright/test";
import { apiHeaders } from "./instance.ts";
import { isPhone } from "./layout.ts";
import { openLive } from "./shopping-list.ts";

/** General's name, as every member's list and its screen show it. */
export const GENERAL = "Ogólny";

/** The conversations on the chat screen, a list named by the screen's heading. */
export function conversationsList(page: Page): Locator {
  return page.getByRole("list", { name: "Czat" });
}

/**
 * A conversation's card on the chat screen: a link named by its kind, read out first, then its
 * name, so it is found by its name alone.
 */
export function conversationLink(page: Page, name: string): Locator {
  return conversationsList(page).getByRole("link", { name });
}

/** Opens the chat screen, and waits until its list is there and its live updates are subscribed. */
export async function openChat(page: Page): Promise<void> {
  await openLive(page, "/chat");
  await expect(page.getByRole("heading", { level: 1, name: "Czat" })).toBeVisible();
  await expect(conversationLink(page, GENERAL)).toBeVisible();
}

/** Opens a conversation from the chat screen by its name, and waits for its heading. */
export async function openConversation(page: Page, name: string): Promise<void> {
  await conversationLink(page, name).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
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
 * member's own post: on a phone above the bottom bar, never half under it.
 */
export async function expectComposerInView(page: Page): Promise<void> {
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error("The page has no fixed viewport");
  const composer = composerOf(page);
  // On a phone the main navigation is the bottom bar; from 768px it is the side bar.
  const bottomBar = page.getByRole("navigation", { name: "Główne" });
  await expect
    .poll(async () => {
      const box = await composer.boundingBox();
      const limit = isPhone(page) ? (await bottomBar.boundingBox())?.y : viewport.height;
      return box !== null && limit !== undefined && box.y >= 0 && box.y + box.height <= limit;
    })
    .toBe(true);
}

/** A message of the open conversation: the list item holding its text, or any other text of it. */
export function messageItem(page: Page, text: string): Locator {
  return page.getByRole("listitem").filter({ hasText: text });
}

/** Picks one of a message's actions, by its label, from the menu beside it. */
export async function messageAction(page: Page, text: string, action: string): Promise<void> {
  await messageItem(page, text).getByRole("button", { name: "Działania na wiadomości" }).click();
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
 * Reacts to a message with an emoji, by its name, through Add reaction beside it: one of the
 * quick reactions, or, with `more`, one of the fuller set under More reactions.
 */
export async function reactTo(
  page: Page,
  text: string,
  emojiName: string,
  { more = false }: { readonly more?: boolean } = {},
): Promise<void> {
  await messageItem(page, text).getByRole("button", { name: "Dodaj reakcję" }).click();
  // A popover by the button from 768px, a drawer on a phone.
  const picker = page.getByRole("dialog", { name: "Reakcje" });
  await expect(picker).toBeVisible();
  if (more) {
    await picker.getByRole("button", { name: "Więcej reakcji" }).click();
    await expect(picker.getByRole("heading", { name: "Na co dzień" })).toBeVisible();
  }
  await picker.getByRole("button", { name: emojiName, exact: true }).click();
  await expect(picker).toBeHidden();
}

/**
 * A message's chip for an emoji, under its bubble, named by the emoji and who reacted with it,
 * such as "Kciuk w górę: Ben i ty"; it shows the emoji and their count.
 */
export function reactionChip(page: Page, text: string, name: string | RegExp): Locator {
  return messageItem(page, text)
    .getByRole("group", { name: "Reakcje" })
    .getByRole("button", { name });
}

/** The button under the conversation's header, "2 przypięte wiadomości", opening its pins. */
export function pinnedBar(page: Page): Locator {
  return page.getByRole("button", { name: /^\d+ przypięt/ });
}

/** Opens the drawer of the conversation's pinned messages from its bar, and answers it. */
export async function openPins(page: Page): Promise<Locator> {
  await pinnedBar(page).click();
  const drawer = page.getByRole("dialog", { name: "Przypięte wiadomości" });
  await expect(drawer).toBeVisible();
  return drawer;
}

/** Picks one of the open conversation's actions, by its label, from the menu in its header. */
export async function conversationAction(page: Page, action: string): Promise<void> {
  await page.getByRole("button", { name: "Działania na rozmowie" }).click();
  await page.getByRole("menuitem", { name: action }).click();
}

/**
 * Makes a private room from the chat screen, through New › Private room, ticking the members by
 * their names; lands on the room, and answers its id.
 */
export async function createPrivateRoom(
  page: Page,
  name: string,
  memberNames: readonly string[],
): Promise<string> {
  await page.getByRole("button", { name: "Nowa" }).click();
  await page.getByRole("menuitem", { name: "Pokój prywatny" }).click();
  const dialog = page.getByRole("dialog", { name: "Nowy pokój prywatny" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Nazwa", { exact: true }).fill(name);
  for (const memberName of memberNames) {
    await dialog.getByRole("checkbox", { name: memberName, exact: true }).check();
  }
  await dialog.getByRole("button", { name: "Utwórz" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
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
export async function postMessageThroughApi(
  page: Page,
  conversationId: string,
  text: string,
): Promise<string> {
  const response = await page.request.post(
    `/api/v1/chat/conversations/${conversationId}/messages`,
    { headers: apiHeaders, data: { text } },
  );
  expect(response.status(), "posting a message").toBe(201);
  const message: unknown = await response.json();
  if (typeof message === "object" && message !== null && "id" in message) {
    if (typeof message.id === "string") return message.id;
  }
  throw new Error("The message posted has no id");
}
