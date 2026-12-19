import {
  itemAddedEvent,
  type Permission,
  type ShoppingItem,
  type ShoppingList,
} from "@nothomealone/contracts";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LiveUpdatesCallbacks, LiveUpdatesClientFactory } from "./api/live-updates-client.ts";
import { i18n } from "./shell/i18n.ts";
import { shoppingListSurface } from "./surfaces/shopping-list/shopping-list-surface.tsx";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

afterEach(async () => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
  await i18n.changeLanguage("en");
});

const MEMBER_ID = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const LIST_IDS = [
  "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081",
  "4fad8152-6071-4f90-a132-4d5e6f708192",
  "5abe9263-7182-4a01-b243-5e6f708192a3",
  "6bcfa374-8293-4b12-8354-6f708192a3b4",
  "7cd0b485-93a4-4c23-9465-708192a3b4c5",
] as const;
const AT = "2026-12-12T10:00:00.000Z";

const list = (index: number, overrides: Partial<ShoppingList> = {}): ShoppingList => ({
  id: LIST_IDS[index]!,
  name: ["Groceries", "DIY", "Party", "Garden", "Pets"][index]!,
  ownerId: MEMBER_ID,
  createdAt: AT,
  openItemCount: 1,
  boughtItemCount: 0,
  private: false,
  archivedAt: null,
  pinned: false,
  ...overrides,
});

let itemNumber = 0;

const item = (name: string, overrides: Partial<ShoppingItem> = {}): ShoppingItem => ({
  id: `50be9263-7182-4a01-b243-${String(++itemNumber).padStart(12, "0")}`,
  name,
  quantity: 1,
  unit: null,
  category: "other",
  note: null,
  addedBy: MEMBER_ID,
  addedAt: AT,
  boughtBy: null,
  boughtAt: null,
  ...overrides,
});

/** The platform's answers, with the lists and the items of each list given. */
function server(
  lists: () => readonly ShoppingList[],
  items: Readonly<Record<string, readonly ShoppingItem[]>> = {},
  permission: Permission = "edit",
): ApiRoutes {
  const details =
    (id: string): ApiRoutes[string] =>
    () => ({
      list: lists().find((entry) => entry.id === id) ?? list(0),
      items: items[id] ?? [],
    });
  return {
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({
      modules: [{ key: "shopping-list", on: true, requires: [], permission }],
    }),
    "GET /api/v1/shopping-list/lists": () => ({ lists: lists() }),
    ...Object.fromEntries(
      LIST_IDS.map((id) => [`GET /api/v1/shopping-list/lists/${id}`, details(id)]),
    ),
  };
}

/** A live-updates client the test sends events through. */
function liveServer() {
  let callbacks: LiveUpdatesCallbacks | undefined;
  const createClient: LiveUpdatesClientFactory = (given) => {
    callbacks = given;
    return { start: () => undefined, stop: () => undefined, subscribe: () => undefined };
  };
  function send(event: Parameters<LiveUpdatesCallbacks["onEvent"]>[0]): void {
    if (callbacks === undefined) throw new Error("No client was made.");
    const { onEvent } = callbacks;
    act(() => {
      onEvent(event);
    });
  }
  return { createClient, send };
}

function render(createClient?: LiveUpdatesClientFactory) {
  return renderApp("/", [shoppingListSurface], createClient);
}

describe("the shopping list's Today card", () => {
  it("shows a loading state until the lists arrive", async () => {
    stubApi({
      ...server(() => []),
      "GET /api/v1/shopping-list/lists": () => new Promise<never>(() => undefined),
    });
    render();

    expect(await screen.findByRole("status", { name: "Loading To buy" })).toBeVisible();
  });

  it("says there is nothing to buy when no list has an open item", async () => {
    stubApi(
      server(() => [
        list(0, { openItemCount: 0, boughtItemCount: 2 }),
        list(1, { archivedAt: AT }),
      ]),
    );
    render();

    expect(await screen.findByText("Nothing to buy")).toBeVisible();
    expect(screen.queryByRole("list", { name: "To buy" })).toBeNull();
  });

  it("shows each list's count, its first open items and a link to it", async () => {
    stubApi(
      server(() => [list(0, { openItemCount: 5 }), list(1, { openItemCount: 1, pinned: true })], {
        [LIST_IDS[0]]: [
          item("Milk"),
          item("Bread", { boughtBy: MEMBER_ID, boughtAt: AT }),
          item("Eggs"),
          item("Butter"),
          item("Cheese"),
          item("Jam"),
        ],
        [LIST_IDS[1]]: [item("Screws")],
      }),
    );
    render();

    const rows = await within(await screen.findByRole("list", { name: "To buy" })).findAllByRole(
      "listitem",
    );
    expect(rows).toHaveLength(2);
    // The pinned list first.
    const diy = within(rows[0]!).getByRole("link");
    expect(diy).toHaveAttribute("href", `/shopping-list/${LIST_IDS[1]}`);
    expect(diy).toHaveTextContent("1 item on DIY");
    expect(await within(rows[0]!).findByText("Screws")).toBeVisible();

    const groceries = within(rows[1]!).getByRole("link");
    expect(groceries).toHaveAttribute("href", `/shopping-list/${LIST_IDS[0]}`);
    expect(groceries).toHaveTextContent("5 items on Groceries");
    expect(await within(rows[1]!).findByText("Milk, Eggs, Butter")).toBeVisible();
    expect(screen.queryByRole("link", { name: /more list/ })).toBeNull();
  });

  it("shows three lists and links to the rest", async () => {
    stubApi(server(() => [0, 1, 2, 3, 4].map((index) => list(index))));
    render();

    const shown = await screen.findByRole("list", { name: "To buy" });
    expect(within(shown).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByRole("link", { name: "2 more lists" })).toHaveAttribute(
      "href",
      "/shopping-list",
    );
  });

  it("says one more list in the singular", async () => {
    stubApi(server(() => [0, 1, 2, 3].map((index) => list(index))));
    render();

    expect(await screen.findByRole("link", { name: "1 more list" })).toBeVisible();
  });

  it("says it couldn't load, and shows the lists after Try again", async () => {
    let failing = true;
    stubApi({
      ...server(() => [list(0)]),
      "GET /api/v1/shopping-list/lists": () =>
        failing ? problem("about:blank", 500) : { lists: [list(0)] },
    });
    const { user } = render();

    expect(await screen.findByText("To buy couldn't be loaded.")).toBeVisible();
    failing = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("link", { name: /1 item on Groceries/ })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("follows a live event that changes a list's open items", async () => {
    let lists = [list(0, { openItemCount: 1 })];
    stubApi(server(() => lists));
    const live = liveServer();
    render(live.createClient);

    expect(await screen.findByRole("link", { name: /1 item on Groceries/ })).toBeVisible();

    lists = [list(0, { openItemCount: 2 })];
    live.send({
      type: itemAddedEvent.type,
      occurredAt: AT,
      sequence: 1,
      listId: LIST_IDS[0],
      itemId: "8de1c596-a4b5-4d34-8576-8192a3b4c5d6",
    });

    expect(await screen.findByRole("link", { name: /2 items on Groceries/ })).toBeVisible();
  });

  it("uses the Polish plural forms", async () => {
    window.localStorage.clear();
    stubApi({
      ...server(() => [
        list(0, { openItemCount: 1 }),
        list(1, { openItemCount: 2 }),
        list(2, { openItemCount: 5 }),
        list(3),
        list(4),
      ]),
      "GET /api/v1/instance": () => ({ defaultLanguage: "pl", demoMode: false }),
    });
    render();

    expect(
      await screen.findByRole("link", { name: /1 pozycja na liście Groceries/ }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: /2 pozycje na liście DIY/ })).toBeVisible();
    expect(screen.getByRole("link", { name: /5 pozycji na liście Party/ })).toBeVisible();
    expect(screen.getByRole("link", { name: "Jeszcze 2 listy" })).toBeVisible();
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Do kupienia/ })).toBeVisible();
    });
    cleanup();
  });
});
