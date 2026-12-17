import { randomUUID } from "node:crypto";
import { expect, type Locator, type Page, type WebSocket } from "@playwright/test";
import { apiHeaders } from "./instance.ts";

/**
 * Every test shares the instance's one family, so whatever a test makes carries a suffix of its
 * own and never clashes with what a test running beside it makes.
 */
export function unique(name: string): string {
  return `${name} ${randomUUID().slice(0, 8)}`;
}

/** The signed-in member's display name, as the server gives it to every member. */
export async function displayNameOf(page: Page): Promise<string> {
  const response = await page.request.get("/api/v1/session");
  expect(response.status(), "reading the session").toBe(200);
  const session: unknown = await response.json();
  if (
    typeof session === "object" &&
    session !== null &&
    "member" in session &&
    typeof session.member === "object" &&
    session.member !== null &&
    "displayName" in session.member &&
    typeof session.member.displayName === "string"
  ) {
    return session.member.displayName;
  }
  throw new Error("The session names no signed-in member");
}

/**
 * Opens a path, and waits until the page's live-updates socket is subscribed: an event published
 * before that would reach the page neither live nor in the data it fetched first.
 *
 * The document being left may still open a socket of its own as the navigation starts, and that
 * one closes without ever being subscribed, so it waits for any socket of the page subscribed and
 * still open once the path has loaded.
 */
export async function openLive(page: Page, path: string): Promise<void> {
  const subscribed = new Set<WebSocket>();
  const watch = (socket: WebSocket): void => {
    socket.on("framereceived", (frame) => {
      if (typeof frame.payload === "string" && frame.payload.includes('"type":"subscribed"')) {
        subscribed.add(socket);
      }
    });
  };
  page.on("websocket", watch);
  try {
    await page.goto(path);
    await expect
      .poll(() => [...subscribed].some((socket) => !socket.isClosed()), {
        message: "the page's live-updates socket is subscribed",
      })
      .toBe(true);
  } finally {
    page.off("websocket", watch);
  }
}

/** Makes a list through the API, as the page's member; answers its id. */
export async function makeList(page: Page, name: string): Promise<string> {
  const response = await page.request.post("/api/v1/shopping-list/lists", {
    headers: apiHeaders,
    data: { name },
  });
  expect(response.status(), "making a list").toBe(201);
  const list: unknown = await response.json();
  if (typeof list === "object" && list !== null && "id" in list && typeof list.id === "string") {
    return list.id;
  }
  throw new Error("The list made has no id");
}

/**
 * Makes a list through the lists screen's New list form, which the page is on; the list then
 * opens, so the page ends on it.
 */
export async function makeListOnScreen(
  page: Page,
  name: string,
  { private: isPrivate = false }: { readonly private?: boolean } = {},
): Promise<void> {
  await page.getByRole("button", { name: "Nowa lista" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Nowa lista" });
  await dialog.getByRole("textbox", { name: "Nazwa listy" }).fill(name);
  if (isPrivate) await dialog.getByRole("checkbox", { name: "Lista prywatna" }).check();
  await dialog.getByRole("button", { name: "Utwórz listę" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

/** An item's fields but its name, as the API takes them; those left out take their defaults. */
export interface ItemFields {
  readonly quantity?: number;
  readonly unit?: string;
  readonly category?: string;
  readonly note?: string;
}

/** Adds an item to a list through the API, as the page's member; answers its id. */
export async function addItem(
  page: Page,
  listId: string,
  name: string,
  fields: ItemFields = {},
): Promise<string> {
  const response = await page.request.post(`/api/v1/shopping-list/lists/${listId}/items`, {
    headers: apiHeaders,
    data: { name, ...fields },
  });
  expect(response.status(), "adding an item").toBe(201);
  const item: unknown = await response.json();
  if (typeof item === "object" && item !== null && "id" in item && typeof item.id === "string") {
    return item.id;
  }
  throw new Error("The item added has no id");
}

/** Ticks an item as bought through the API, as the page's member. */
export async function tickItem(page: Page, itemId: string): Promise<void> {
  const response = await page.request.put(`/api/v1/shopping-list/items/${itemId}/bought`, {
    headers: apiHeaders,
  });
  expect(response.status(), "ticking an item").toBe(200);
}

/** An item's row on a list's screen, found by its checkbox, whose name is the item's. */
export function itemRow(page: Page, item: string): Locator {
  return page
    .getByRole("listitem")
    .filter({ has: page.getByRole("checkbox", { name: item, exact: true }) });
}

/**
 * Opens the list's Bought group unless it is open already, as it starts: the device remembers it
 * closed only once the member closes it.
 */
export async function openBought(page: Page): Promise<void> {
  const toggle = page.getByRole("button", { name: /^Kupione/ });
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}

/** Opens one of the list's menu items, from its ⋯ button. */
export async function chooseFromListMenu(page: Page, item: string): Promise<void> {
  await page.getByRole("button", { name: "Opcje listy" }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

/** Opens an item's details from its row; answers the dialog, named by the item. */
export async function openDetails(page: Page, item: string): Promise<Locator> {
  await page.getByRole("button", { name: `Szczegóły: ${item}`, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: item, exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

/**
 * Sets the family's category order through the API, as the page's member: the keys given first,
 * the others after them.
 */
export async function setCategoryOrder(page: Page, categories: readonly string[]): Promise<void> {
  const response = await page.request.put("/api/v1/shopping-list/category-order", {
    headers: apiHeaders,
    data: { categories },
  });
  expect(response.status(), "setting the category order").toBe(200);
}
