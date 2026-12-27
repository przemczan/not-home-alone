import {
  CATEGORY_KEYS,
  boughtItemsClearedEvent,
  categoryOrderChangedEvent,
  itemAddedEvent,
  itemChangedEvent,
  itemDeletedEvent,
  itemTickedEvent,
  itemUntickedEvent,
  listArchivedEvent,
  listCreatedEvent,
  listDeletedEvent,
  listRenamedEvent,
  listRestoredEvent,
  listShownEvent,
  type Member,
  shoppingCategoryOrderSchema,
  shoppingItemSchema,
  type CategoryKey,
  type Permission,
  type ShoppingItem,
  type ShoppingList,
  type ShoppingSuggestion,
} from "@nothomealone/contracts";
import { onlineManager } from "@tanstack/react-query";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { dropFromOutbox } from "./api/offline/dropped.ts";
import { addToOutbox, outboxEntries } from "./api/offline/outbox.ts";
import { tickEntry } from "./api/offline/testing.ts";
import { shoppingListQueryKey, shoppingListsQueryKey } from "./api/shopping-list.ts";
import { i18n } from "./shell/i18n.ts";
import { amountOf } from "./shell/item-amount.ts";
import { surfaces } from "./surfaces.ts";
import { shoppingListSurface } from "./surfaces/shopping-list/shopping-list-surface.tsx";
import {
  problem,
  renderApp,
  signedInAs,
  stubApi,
  type ApiCall,
  type ApiRoutes,
} from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const GONE = "2d8b6f30-4e5c-4d7e-8f10-2b3c4d5e6f70";
const LIST_ID = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const OTHER_LIST_ID = "4fad8152-6071-4f90-a132-4d5e6f708192";
const OLD_LIST_ID = "a503e7b8-c6d7-4f56-8798-a3b4c5d6e7f8";
const MILK_ID = "50be9263-7182-4a01-b243-5e6f708192a3";
const BREAD_ID = "61cfa374-8293-4b12-8354-6f708192a3b4";
const AT = "2026-12-12T10:00:00.000Z";

const members: readonly Member[] = [
  {
    id: ANNA,
    username: "anna",
    displayName: "Anna",
    role: "parent",
    isAdmin: true,
    state: "active",
    colour: "orange",
    customColour: null,
    avatarUrl: null,
    birthday: null,
  },
  {
    id: BEN,
    username: "ben",
    displayName: "Ben",
    role: "child",
    isAdmin: false,
    state: "active",
    colour: "green",
    customColour: null,
    avatarUrl: null,
    birthday: null,
  },
];

const list = (overrides: Partial<ShoppingList> = {}): ShoppingList => ({
  id: LIST_ID,
  name: "Groceries",
  ownerId: ANNA,
  createdAt: AT,
  openItemCount: 1,
  boughtItemCount: 0,
  private: false,
  archivedAt: null,
  pinned: false,
  ...overrides,
});

const milk = (overrides: Partial<ShoppingItem> = {}): ShoppingItem => ({
  id: MILK_ID,
  name: "Milk",
  quantity: 1,
  unit: null,
  category: "dairy",
  note: null,
  addedBy: BEN,
  addedAt: AT,
  boughtBy: null,
  boughtAt: null,
  ...overrides,
});

const bread: ShoppingItem = {
  id: BREAD_ID,
  name: "Bread",
  quantity: 1,
  unit: null,
  category: "bakery",
  note: null,
  addedBy: GONE,
  addedAt: AT,
  boughtBy: ANNA,
  boughtAt: AT,
};

/** The id the app made for an item it adds, which the server keeps as the item's. */
function addedId(call: ApiCall): string {
  return z.object({ id: z.uuid() }).parse(call.body).id;
}

/** The server's answers every screen needs, with the member's permission on the module. */
function platform(permission: Permission = "edit"): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({
      modules: [{ key: "shopping-list", on: true, requires: [], permission }],
    }),
    "GET /api/v1/members": () => ({ members }),
    "GET /api/v1/shopping-list/category-order": () => ({ categories: [...CATEGORY_KEYS] }),
  };
}

it("is the app's registered surface", () => {
  expect(surfaces).toContain(shoppingListSurface);
});

describe("the lists screen", () => {
  it("shows each list with its open item count, and makes a list in a dialog that opens it", async () => {
    let lists = [
      list({ openItemCount: 1 }),
      list({ id: OTHER_LIST_ID, name: "DIY", openItemCount: 3 }),
    ];
    const calls = stubApi({
      ...platform(),
      "GET /api/v1/shopping-list/lists": () => ({ lists }),
      "POST /api/v1/shopping-list/lists": () => {
        const made = list({
          id: "72d0b485-93a4-4c23-9465-708192a3b4c5",
          name: "Party",
          openItemCount: 0,
        });
        lists = [...lists, made];
        return Response.json(made, { status: 201 });
      },
      "GET /api/v1/shopping-list/lists/72d0b485-93a4-4c23-9465-708192a3b4c5": () => ({
        list: list({ id: "72d0b485-93a4-4c23-9465-708192a3b4c5", name: "Party" }),
        items: [],
      }),
    });
    const { user } = renderApp("/shopping-list", surfaces);

    const shown = await screen.findByRole("list", { name: "Shopping lists" });
    expect(within(shown).getByRole("link", { name: /^Groceries/ })).toHaveAttribute(
      "href",
      `/shopping-list/${LIST_ID}`,
    );
    expect(within(shown).getByText("1 item to buy")).toBeVisible();
    expect(within(shown).getByText("3 items to buy")).toBeVisible();

    expect(screen.queryByRole("textbox", { name: "List name" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "New list" }));
    const dialog = screen.getByRole("dialog", { name: "New list" });
    const field = within(dialog).getByRole("textbox", { name: "List name" });
    expect(field).toHaveAttribute("maxLength", "80");
    await user.type(field, "  Party  ");
    await user.click(within(dialog).getByRole("button", { name: "Make the list" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Party" })).toBeVisible();
    expect(screen.queryByRole("dialog", { name: "New list" })).toBeNull();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      name: "Party",
      private: false,
    });
  });

  it("makes nothing on Cancel, and asks for a name rather than send an empty one", async () => {
    const calls = stubApi({
      ...platform(),
      "GET /api/v1/shopping-list/lists": () => ({ lists: [list()] }),
    });
    const { user } = renderApp("/shopping-list", surfaces);

    await user.click(await screen.findByRole("button", { name: "New list" }));
    let dialog = screen.getByRole("dialog", { name: "New list" });
    await user.type(within(dialog).getByRole("textbox", { name: "List name" }), "Party");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog", { name: "New list" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "New list" }));
    dialog = screen.getByRole("dialog", { name: "New list" });
    const field = within(dialog).getByRole("textbox", { name: "List name" });
    expect(field).toHaveValue("");
    await user.click(within(dialog).getByRole("button", { name: "Make the list" }));
    expect(field).toHaveAccessibleDescription("Give the list a name.");
    expect(field).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "New list" })).toBeNull();

    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("shows a server error inside the dialog", async () => {
    stubApi({
      ...platform(),
      "GET /api/v1/shopping-list/lists": () => ({ lists: [list()] }),
      "POST /api/v1/shopping-list/lists": () => new Response(null, { status: 500 }),
    });
    const { user } = renderApp("/shopping-list", surfaces);

    await user.click(await screen.findByRole("button", { name: "New list" }));
    const dialog = screen.getByRole("dialog", { name: "New list" });
    await user.type(within(dialog).getByRole("textbox", { name: "List name" }), "Party");
    await user.click(within(dialog).getByRole("button", { name: "Make the list" }));

    expect(await within(dialog).findByRole("alert")).toBeVisible();
  });

  it("sends nothing from the dialog once the connection drops, and says why", async () => {
    const calls = stubApi({
      ...platform(),
      "GET /api/v1/shopping-list/lists": () => ({ lists: [list()] }),
    });
    const { user } = renderApp("/shopping-list", surfaces);

    await user.click(await screen.findByRole("button", { name: "New list" }));
    const dialog = screen.getByRole("dialog", { name: "New list" });
    await user.type(within(dialog).getByRole("textbox", { name: "List name" }), "Party");
    goOffline();
    await user.click(within(dialog).getByRole("button", { name: "Make the list" }));

    expect(within(dialog).getByText("Needs a connection")).toBeVisible();
    expect(screen.getByRole("dialog", { name: "New list" })).toBeVisible();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
    goOnline();
  });

  it("makes a private list", async () => {
    const calls = stubApi({
      ...platform(),
      "GET /api/v1/shopping-list/lists": () => ({ lists: [] }),
      "POST /api/v1/shopping-list/lists": () =>
        Response.json(list({ name: "Gifts", private: true }), { status: 201 }),
    });
    const { user } = renderApp("/shopping-list", surfaces);

    // With no lists, the empty state offers it too.
    await user.click((await screen.findAllByRole("button", { name: "New list" }))[0]!);
    await user.type(screen.getByRole("textbox", { name: "List name" }), "Gifts");
    const checkbox = screen.getByRole("checkbox", { name: "Private list" });
    expect(checkbox).toHaveAccessibleDescription(
      "Only you will see it. You can share it with the family later.",
    );
    await user.click(checkbox);
    await user.click(screen.getByRole("button", { name: "Make the list" }));

    await waitFor(() => {
      expect(calls.some((call) => call.method === "POST")).toBe(true);
    });
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      name: "Gifts",
      private: true,
    });
  });

  it("shows pinned lists first, marks private ones, and folds the archived away", async () => {
    stubApi({
      ...platform(),
      "GET /api/v1/shopping-list/lists": () => ({
        lists: [
          list(),
          list({ id: OTHER_LIST_ID, name: "Gifts", private: true, pinned: true }),
          list({ id: OLD_LIST_ID, name: "Christmas", archivedAt: AT }),
        ],
      }),
    });
    const { user } = renderApp("/shopping-list", surfaces);

    const shown = await screen.findByRole("list", { name: "Shopping lists" });
    const links = within(shown).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      `/shopping-list/${OTHER_LIST_ID}`,
      `/shopping-list/${LIST_ID}`,
    ]);
    expect(within(links[0]!).getByRole("img", { name: "Private" })).toBeVisible();
    expect(within(links[0]!).getByRole("img", { name: "Pinned" })).toBeVisible();
    expect(within(links[1]!).queryByRole("img")).toBeNull();

    const archived = screen.getByRole("button", { name: "Archived" });
    expect(archived).toHaveAttribute("aria-expanded", "false");
    await user.click(archived);
    expect(archived).toHaveAttribute("aria-expanded", "true");
    expect(
      within(screen.getByRole("list", { name: "Archived" })).getByRole("link", {
        name: /^Christmas/,
      }),
    ).toHaveAttribute("href", `/shopping-list/${OLD_LIST_ID}`);
  });

  it("deletes a list from its row's menu after the list menu's confirmation", async () => {
    let lists = [list(), list({ id: OTHER_LIST_ID, name: "DIY" })];
    const calls = stubApi({
      ...platform(),
      "GET /api/v1/shopping-list/lists": () => ({ lists }),
      [`DELETE /api/v1/shopping-list/lists/${LIST_ID}`]: () => {
        lists = lists.filter((each) => each.id !== LIST_ID);
        return new Response(null, { status: 204 });
      },
    });
    const { user } = renderApp("/shopping-list", surfaces);

    await user.click(await screen.findByRole("button", { name: "Actions for Groceries" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete the list" }));
    const confirm = screen.getByRole("dialog", { name: "Delete Groceries?" });
    expect(confirm).toHaveAccessibleDescription("The list and all its items go for good.");
    await user.click(within(confirm).getByRole("button", { name: "Delete" }));

    await waitFor(() => {
      expect(screen.queryByRole("link", { name: /^Groceries/ })).toBeNull();
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("link", { name: /^DIY/ })).toBeVisible();
    expect(calls.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual([
      `/api/v1/shopping-list/lists/${LIST_ID}`,
    ]);
  });

  it("keeps a list on Keep it, and offers no row menu to a member who may not delete", async () => {
    const calls = stubApi({
      ...platform(),
      "GET /api/v1/session": () => signedInAs({ id: BEN, role: "child", isAdmin: false }),
      "GET /api/v1/shopping-list/lists": () => ({
        lists: [list(), list({ id: OTHER_LIST_ID, name: "Ben's", ownerId: BEN })],
      }),
    });
    const { user } = renderApp("/shopping-list", surfaces);

    await user.click(await screen.findByRole("button", { name: "Actions for Ben's" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete the list" }));
    await user.click(screen.getByRole("button", { name: "Keep it" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    // Anna's list: a Child may delete only their own.
    expect(screen.queryByRole("button", { name: "Actions for Groceries" })).toBeNull();
    expect(calls.filter((call) => call.method === "DELETE")).toEqual([]);
  });

  it("says when there are no lists yet", async () => {
    stubApi({ ...platform(), "GET /api/v1/shopping-list/lists": () => ({ lists: [] }) });
    renderApp("/shopping-list", surfaces);

    expect(await screen.findByText("No lists yet")).toBeVisible();
    expect(screen.getAllByRole("button", { name: "New list" })).toHaveLength(2);
  });
});

describe("the list screen", () => {
  it("shows who added each item, and ticks one", async () => {
    let items = [milk(), bread];
    const calls = stubApi({
      ...platform(),
      [`GET /api/v1/shopping-list/lists/${LIST_ID}`]: () => ({ list: list(), items }),
      [`PUT /api/v1/shopping-list/items/${MILK_ID}/bought`]: () => {
        const ticked = milk({ boughtBy: ANNA, boughtAt: AT });
        items = [bread, ticked];
        return ticked;
      },
    });
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    expect(await screen.findByRole("heading", { level: 1, name: "Groceries" })).toBeVisible();
    expect(await screen.findByText("Made by Anna")).toBeVisible();
    expect(screen.getByText("1 item to buy")).toBeVisible();
    expect(screen.queryByText("View only")).toBeNull();
    expect(screen.getByRole("link", { name: "All lists" })).toHaveAttribute(
      "href",
      "/shopping-list",
    );
    const dairy = await screen.findByRole("list", { name: "Dairy" });
    expect(within(dairy).getByRole("checkbox", { name: "Milk" })).not.toBeChecked();
    expect(await within(dairy).findByRole("img", { name: "Added by Ben" })).toBeVisible();
    // Bought items fold into a group that starts open.
    await boughtOpen();
    const boughtList = screen.getByRole("list", { name: "Bought" });
    expect(within(boughtList).getByRole("checkbox", { name: "Bread" })).toBeChecked();
    expect(
      within(boughtList).getByRole("img", { name: "Added by someone no longer in the family" }),
    ).toBeVisible();

    await user.click(screen.getByRole("checkbox", { name: "Milk" }));

    await waitFor(() => {
      expect(screen.getByRole("checkbox", { name: "Milk" })).toBeChecked();
    });
    // Ticked at once; the outbox sends it with the change's own key, so a repeat is safe.
    await waitFor(() => {
      expect(calls.find((call) => call.method === "PUT")?.headers.get("Idempotency-Key")).toMatch(
        /^[\da-f-]{36}$/,
      );
    });
    expect(screen.queryByRole("list", { name: "Dairy" })).toBeNull();
    expect(
      within(screen.getByRole("list", { name: "Bought" })).getAllByRole("checkbox"),
    ).toHaveLength(2);
    expect(screen.getByText("0 items to buy")).toBeVisible();
  });

  it("says once that an assistant added an item, on its row and in its details", async () => {
    stubApi({
      ...platform(),
      [`GET /api/v1/shopping-list/lists/${LIST_ID}`]: () => ({
        list: list(),
        items: [
          milk({ addedBy: ANNA, addedThrough: { id: "c2", name: "Claude", memberId: ANNA } }),
        ],
      }),
    });
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    expect(await screen.findByRole("img", { name: "Added by Anna through Claude" })).toBeVisible();
    expect(screen.queryByRole("img", { name: "Added by Anna" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Details of Milk" }));
    const details = await screen.findByRole("dialog", { name: "Milk" });
    expect(within(details).getByText("Added by Anna through Claude")).toBeVisible();
    expect(within(details).queryByText("Added by Anna")).toBeNull();
  });

  it("ticks an item and unticks it from the open Bought group, from a fresh start", async () => {
    let item = milk();
    const calls = stubApi({
      ...platform(),
      [`GET /api/v1/shopping-list/lists/${LIST_ID}`]: () => ({ list: list(), items: [item] }),
      [`PUT /api/v1/shopping-list/items/${MILK_ID}/bought`]: () => {
        item = milk({ boughtBy: ANNA, boughtAt: AT });
        return item;
      },
      [`DELETE /api/v1/shopping-list/items/${MILK_ID}/bought`]: () => {
        item = milk();
        return item;
      },
    });
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await user.click(await screen.findByRole("checkbox", { name: "Milk" }));
    // The ticked item stays in sight, in the Bought group, which starts open.
    await boughtOpen();
    const ticked = within(screen.getByRole("list", { name: "Bought" })).getByRole("checkbox", {
      name: "Milk",
    });
    expect(ticked).toBeChecked();
    await waitFor(() => {
      expect(item.boughtBy).toBe(ANNA);
    });

    await user.click(ticked);

    const dairy = await screen.findByRole("list", { name: "Dairy" });
    expect(within(dairy).getByRole("checkbox", { name: "Milk" })).not.toBeChecked();
    await waitFor(() => {
      expect(item.boughtBy).toBeNull();
    });
    const changes = calls.filter((call) => call.path.endsWith("/bought"));
    expect(changes.map((call) => call.method)).toEqual(["PUT", "DELETE"]);
    // Neither change waits nor was refused.
    await waitFor(async () => {
      expect(await outboxEntries(ANNA)).toEqual([]);
    });
    expect(screen.queryByText(/couldn't be applied/)).toBeNull();
    expect(screen.queryByText(/offline/)).toBeNull();
  });

  it("shows the amount, unit and note on the row, and who bought it in its details", async () => {
    stubApi({
      ...platform(),
      [`GET /api/v1/shopping-list/lists/${LIST_ID}`]: () => ({
        list: list(),
        items: [
          milk({ quantity: 2, unit: "bottle", note: "Lactose-free, the blue one" }),
          { ...bread, quantity: 0.5, unit: "kg" },
        ],
      }),
    });
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    expect(await screen.findByRole("checkbox", { name: "Milk" })).toHaveAccessibleDescription(
      "2 bottles · Lactose-free, the blue one",
    );
    await boughtOpen();
    expect(screen.getByRole("checkbox", { name: "Bread" })).toHaveAccessibleDescription("0.5 kg");

    await user.click(screen.getByRole("button", { name: "Details of Bread" }));
    const details = screen.getByRole("dialog", { name: "Bread" });
    expect(await within(details).findByText("Bought by Anna")).toBeVisible();
    expect(within(details).getByText("Added by someone no longer in the family")).toBeVisible();
  });

  it("marks who left the family as removed", async () => {
    const cleo: Member = {
      id: GONE,
      username: `removed:${GONE}`,
      displayName: "Cleo",
      role: "child",
      isAdmin: false,
      state: "removed",
      colour: "blue",
      customColour: null,
      avatarUrl: null,
      birthday: null,
    };
    stubApi({
      ...platform(),
      "GET /api/v1/members": () => ({ members: [...members, cleo] }),
      [`GET /api/v1/shopping-list/lists/${LIST_ID}`]: () => ({
        list: list({ ownerId: GONE }),
        items: [milk({ boughtBy: GONE, boughtAt: AT }), bread],
      }),
    });
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await boughtOpen();
    expect(await screen.findByRole("img", { name: "Added by Cleo (removed)" })).toBeVisible();
    expect(screen.getByText("Made by Cleo (removed)")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Details of Milk" }));
    expect(
      within(screen.getByRole("dialog", { name: "Milk" })).getByText("Bought by Cleo (removed)"),
    ).toBeVisible();
  });

  it("renames the list from its menu and adds an item with Enter", async () => {
    let name = "Groceries";
    let items: ShoppingItem[] = [];
    const calls = stubApi({
      ...platform(),
      [`GET /api/v1/shopping-list/lists/${LIST_ID}`]: () => ({ list: list({ name }), items }),
      [`PATCH /api/v1/shopping-list/lists/${LIST_ID}`]: () => {
        name = "Weekend";
        return list({ name });
      },
      [`POST /api/v1/shopping-list/lists/${LIST_ID}/items`]: (call) => {
        items = [milk({ id: addedId(call), addedBy: ANNA, category: "other" })];
        return Response.json(items[0], { status: 201 });
      },
    });
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await menuItems(user);
    await user.click(screen.getByRole("menuitem", { name: "Rename the list" }));
    const renameDialog = screen.getByRole("dialog", { name: "Rename the list" });
    const nameField = within(renameDialog).getByRole("textbox", { name: "List name" });
    expect(nameField).toHaveValue("Groceries");
    await user.clear(nameField);
    await user.type(nameField, "Weekend");
    await user.click(within(renameDialog).getByRole("button", { name: "Save the name" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Weekend" })).toBeVisible();
    expect(screen.queryByRole("dialog", { name: "Rename the list" })).toBeNull();

    const itemField = screen.getByRole("combobox", { name: "Item name" });
    await user.type(itemField, "Milk{Enter}");
    expect(itemField).toHaveFocus();

    expect(await screen.findByRole("checkbox", { name: "Milk" })).toBeVisible();
    expect(await screen.findByRole("img", { name: "Added by Anna" })).toBeVisible();
    expect(itemField).toHaveValue("");
    await waitFor(() => {
      expect(calls.some((call) => call.method === "POST")).toBe(true);
    });
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({ name: "Weekend" });
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      id: expect.any(String),
      name: "Milk",
    });
  });

  it("says when there is no such list", async () => {
    stubApi(platform());
    renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    expect(await screen.findByText("There is no such list.")).toBeVisible();
  });
});

/** The list screen with these items, the session of a member, and any other routes. */
function listScreen(
  items: () => readonly ShoppingItem[],
  routes: ApiRoutes = {},
  session = signedInAs(),
): ApiRoutes {
  return {
    ...platform(),
    "GET /api/v1/session": () => session,
    [`GET /api/v1/shopping-list/lists/${LIST_ID}`]: () => ({ list: list(), items: items() }),
    ...routes,
  };
}

/** The list's Bought group's toggle, once it shows: the group starts open with nothing stored. */
async function boughtOpen(): Promise<HTMLElement> {
  const toggle = await screen.findByRole("button", { name: /^Bought/ });
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  return toggle;
}

const EGGS_ID = "83e1c596-a4b5-4d34-a576-8192a3b4c5d6";
const APPLES_ID = "94f2d6a7-b5c6-4e45-b687-92a3b4c5d6e7";

/** What each PATCH sent, in order. */
const patchBodies = (calls: readonly ApiCall[]) =>
  calls.filter((call) => call.method === "PATCH").map((call) => call.body);

describe("an item's details", () => {
  it("sends only the fields that changed, and nothing when none did", async () => {
    let item = milk({ quantity: 2, unit: "l", note: "Organic" });
    const calls = stubApi(
      listScreen(() => [item], {
        [`PATCH /api/v1/shopping-list/items/${MILK_ID}`]: (call) => {
          item = shoppingItemSchema.parse({
            ...item,
            ...shoppingItemSchema.partial().parse(call.body),
          });
          return item;
        },
      }),
    );
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Details of Milk" }));
    let details = screen.getByRole("dialog", { name: "Milk" });
    expect(within(details).getByRole("textbox", { name: "Quantity" })).toHaveValue("2");
    await user.click(within(details).getByRole("button", { name: "Save the item" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    await user.click(screen.getByRole("button", { name: "Details of Milk" }));
    details = screen.getByRole("dialog", { name: "Milk" });
    const quantity = within(details).getByRole("textbox", { name: "Quantity" });
    await user.clear(quantity);
    await user.type(quantity, "1,5");
    await user.selectOptions(within(details).getByRole("combobox", { name: "Unit" }), "No unit");
    await user.selectOptions(
      within(details).getByRole("combobox", { name: "Category" }),
      "Beverages",
    );
    await user.clear(within(details).getByRole("textbox", { name: "Note" }));
    await user.click(within(details).getByRole("button", { name: "Save the item" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    // The outbox sends it after the dialog closes. The first save sent nothing, so it is the only one.
    await waitFor(() => {
      expect(patchBodies(calls)).toEqual([
        { quantity: 1.5, unit: null, category: "beverages", note: null },
      ]);
    });
    expect(await screen.findByRole("list", { name: "Beverages" })).toBeVisible();
  });

  it("keeps another member's change made while the details are open", async () => {
    let item = milk({ quantity: 2, note: "Organic" });
    const calls = stubApi(
      listScreen(() => [item], {
        [`PATCH /api/v1/shopping-list/items/${MILK_ID}`]: (call) => {
          item = shoppingItemSchema.parse({
            ...item,
            ...shoppingItemSchema.partial().parse(call.body),
          });
          return item;
        },
      }),
    );
    const { user, queryClient } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Details of Milk" }));
    const details = screen.getByRole("dialog", { name: "Milk" });
    item = milk({ quantity: 3, note: "Organic" });
    await queryClient.invalidateQueries({ queryKey: shoppingListQueryKey(LIST_ID) });
    const note = within(details).getByRole("textbox", { name: "Note" });
    await user.clear(note);
    await user.type(note, "Lactose-free");
    await user.click(within(details).getByRole("button", { name: "Save the item" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    await waitFor(() => {
      expect(patchBodies(calls)).toEqual([{ note: "Lactose-free" }]);
    });
  });

  it("says when the quantity isn't a valid one", async () => {
    const calls = stubApi(listScreen(() => [milk()]));
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Details of Milk" }));
    const details = screen.getByRole("dialog", { name: "Milk" });
    const quantity = within(details).getByRole("textbox", { name: "Quantity" });
    await user.clear(quantity);
    await user.type(quantity, "0,1234");
    await user.click(within(details).getByRole("button", { name: "Save the item" }));

    expect(quantity).toHaveAccessibleDescription("Use 0.001 to 9999.");
    expect(calls.some((call) => call.method === "PATCH")).toBe(false);
  });

  it.each([
    {
      who: "a Child who added it",
      session: { id: BEN, role: "child", isAdmin: false },
      shown: true,
    },
    {
      who: "a Child who didn't add it",
      session: { id: ANNA, role: "child", isAdmin: false },
      shown: false,
    },
    { who: "a Parent", session: { id: ANNA, role: "parent", isAdmin: false }, shown: true },
    { who: "an admin", session: { id: ANNA, role: "child", isAdmin: true }, shown: true },
  ] as const)("lets $who delete it: $shown", async ({ session, shown }) => {
    stubApi(listScreen(() => [milk()], {}, signedInAs(session)));
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Details of Milk" }));
    const details = screen.getByRole("dialog", { name: "Milk" });
    expect(within(details).getByRole("button", { name: "Save the item" })).toBeVisible();
    expect(within(details).queryByRole("button", { name: "Delete the item" }) !== null).toBe(shown);
  });

  it("deletes it after a confirmation", async () => {
    let items = [milk()];
    const calls = stubApi(
      listScreen(() => items, {
        [`DELETE /api/v1/shopping-list/items/${MILK_ID}`]: () => {
          items = [];
          return new Response(null, { status: 204 });
        },
      }),
    );
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Details of Milk" }));
    await user.click(screen.getByRole("button", { name: "Delete the item" }));
    const confirm = screen.getByRole("dialog", { name: "Delete Milk?" });
    expect(confirm).toHaveAccessibleDescription("It leaves the list for good, for everyone.");
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
    await user.click(within(confirm).getByRole("button", { name: "Delete" }));

    expect(
      await screen.findByText(
        "Nothing to buy yet. Add the first item and everyone sees it at once.",
      ),
    ).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
  });

  it("is read-only for a member who may only view", async () => {
    stubApi({ ...listScreen(() => [milk({ note: "Organic" })]), ...platformView() });
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Details of Milk" }));
    const details = screen.getByRole("dialog", { name: "Milk" });
    expect(await within(details).findByText("Added by Ben")).toBeVisible();
    expect(within(details).getByText("Organic")).toBeVisible();
    expect(within(details).getByText("Dairy")).toBeVisible();
    expect(within(details).queryByRole("textbox")).toBeNull();
    expect(within(details).queryByRole("button", { name: "Save the item" })).toBeNull();
    expect(within(details).queryByRole("button", { name: "Delete the item" })).toBeNull();
  });
});

function platformView(): ApiRoutes {
  return {
    "GET /api/v1/modules": () => ({
      modules: [{ key: "shopping-list", on: true, requires: [], permission: "view" }],
    }),
  };
}

describe("grouping and display", () => {
  const produce: ShoppingItem = { ...milk(), id: APPLES_ID, name: "Apples", category: "produce" };

  it("groups the items to buy by the family's category order, bought ones below", async () => {
    stubApi(
      listScreen(() => [produce, milk(), bread], {
        "GET /api/v1/shopping-list/category-order": () => ({
          categories: ["dairy", "bakery", "produce"],
        }),
      }),
    );
    renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await screen.findByRole("list", { name: "Produce" });
    const headings = within(screen.getByRole("region", { name: "Items" }))
      .getAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent);
    expect(headings).toEqual(["Dairy", "Produce", "Bought 1"]);
    expect(within(screen.getByRole("list", { name: "Dairy" })).getByText("Milk")).toBeVisible();
  });

  it("folds bought items into a group that starts open, and remembers it closed on the device", async () => {
    stubApi(listScreen(() => [milk(), bread]));
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    const toggle = await boughtOpen();
    expect(screen.getByRole("checkbox", { name: "Bread" })).toBeVisible();
    // Clear bought items sits at the group's foot.
    expect(screen.getByRole("button", { name: "Clear bought items" })).toBeVisible();
    expect(screen.queryByText(/hidden/)).toBeNull();

    await user.click(toggle);
    expect(screen.queryByRole("checkbox", { name: "Bread" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Clear bought items" })).toBeNull();
    expect(window.localStorage.getItem("nha-shopping-list-show-bought")).toBe("false");

    cleanup();
    const again = renderApp(`/shopping-list/${LIST_ID}`, surfaces);
    const closed = await screen.findByRole("button", { name: "Bought 1" });
    expect(closed).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("checkbox", { name: "Bread" })).toBeNull();

    await again.user.click(closed);
    expect(screen.getByRole("checkbox", { name: "Bread" })).toBeVisible();
    expect(window.localStorage.getItem("nha-shopping-list-show-bought")).toBeNull();
    expect(toggle).not.toBeInTheDocument();
  });

  it("keeps the group closed for a member who closed it", async () => {
    window.localStorage.setItem("nha-shopping-list-show-bought", "false");
    stubApi(listScreen(() => [milk(), bread]));
    renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    expect(await screen.findByRole("button", { name: "Bought 1" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.queryByRole("checkbox", { name: "Bread" })).toBeNull();
  });

  it("in shopping mode, keeps bought items at the bottom and highlights what others add", async () => {
    let items: ShoppingItem[] = [bread, milk()];
    stubApi(listScreen(() => items));
    const { user, queryClient } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    const shoppingMode = await screen.findByRole("button", { name: "Shopping mode" });
    expect(shoppingMode).toHaveAttribute("aria-pressed", "false");
    expect(shoppingMode).toHaveAccessibleDescription(
      "Items others add from now on stand out until you open or tick them.",
    );
    await user.click(shoppingMode);
    expect(shoppingMode).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("New")).toBeNull();

    items = [
      milk(),
      { ...milk(), id: EGGS_ID, name: "Eggs", addedBy: BEN },
      { ...milk(), id: APPLES_ID, name: "Apples", addedBy: ANNA, category: "produce" },
      bread,
    ];
    await queryClient.invalidateQueries({ queryKey: shoppingListQueryKey(LIST_ID) });

    const eggs = (await screen.findByRole("checkbox", { name: "Eggs" })).closest("li")!;
    expect(within(eggs).getByText("New")).toBeVisible();
    const apples = screen.getByRole("checkbox", { name: "Apples" }).closest("li")!;
    expect(within(apples).queryByText("New")).toBeNull();
    const milkRow = screen.getByRole("checkbox", { name: "Milk" }).closest("li")!;
    expect(within(milkRow).queryByText("New")).toBeNull();
    const headings = within(screen.getByRole("region", { name: "Items" }))
      .getAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent);
    expect(headings.at(-1)).toBe("Bought 1");

    // Seen once opened.
    await user.click(within(eggs).getByRole("button", { name: "Details of Eggs" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(within(eggs).queryByText("New")).toBeNull();
  });

  it("clears the bought items after a confirmation that says how many", async () => {
    let items: ShoppingItem[] = [milk(), bread, { ...bread, id: EGGS_ID, name: "Eggs" }];
    const calls = stubApi(
      listScreen(() => items, {
        [`DELETE /api/v1/shopping-list/lists/${LIST_ID}/bought-items`]: () => {
          items = [milk()];
          return { clearedCount: 2 };
        },
      }),
    );
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await boughtOpen();
    await user.click(screen.getByRole("button", { name: "Clear bought items" }));
    const confirm = screen.getByRole("dialog", { name: "Clear 2 bought items?" });
    await user.click(within(confirm).getByRole("button", { name: "Clear" }));

    await waitFor(() => {
      expect(screen.queryByRole("list", { name: "Bought" })).toBeNull();
    });
    expect(screen.queryByRole("button", { name: /^Bought/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Clear bought items" })).toBeNull();
    const clears = calls.filter((call) => call.method === "DELETE");
    expect(clears).toHaveLength(1);
    // It names the items the member saw bought, so one ticked off after that stays.
    expect(clears[0]?.body).toEqual({ itemIds: [BREAD_ID, EGGS_ID] });
  });
});

describe("selecting items", () => {
  it("deletes the picked items after one question, one already gone among them", async () => {
    let items: ShoppingItem[] = [milk(), bread, { ...bread, id: EGGS_ID, name: "Eggs" }];
    const calls = stubApi(
      listScreen(() => items, {
        [`DELETE /api/v1/shopping-list/items/${MILK_ID}`]: () =>
          problem("/problems/not-found", 404),
        [`DELETE /api/v1/shopping-list/items/${BREAD_ID}`]: () => {
          items = items.filter((item) => item.id === EGGS_ID);
          return new Response(null, { status: 204 });
        },
      }),
    );
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await menuItems(user);
    await user.click(screen.getByRole("menuitem", { name: "Select items" }));
    expect(screen.queryByLabelText("Item name")).toBeNull();
    expect(screen.getByRole("button", { name: "Pick items to delete" })).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "Select Milk" }));
    await user.click(screen.getByRole("checkbox", { name: "Select Bread" }));
    expect(screen.getByText("2 selected")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Delete 2 items" }));
    const confirm = screen.getByRole("dialog", { name: "Delete 2 items?" });
    await user.click(within(confirm).getByRole("button", { name: "Delete" }));

    // Selecting is over: the checkboxes tick items off again.
    expect(await screen.findByRole("checkbox", { name: "Eggs" })).toBeChecked();
    await waitFor(() => {
      expect(screen.queryByRole("checkbox", { name: "Bread" })).toBeNull();
    });
    expect(calls.filter((call) => call.method !== "GET").map((call) => call.method)).toEqual([
      "DELETE",
      "DELETE",
    ]);
    expect(screen.getByRole("button", { name: "List actions" })).toHaveFocus();
  });

  it("lets a Child pick only the items they added", async () => {
    let items: ShoppingItem[] = [milk(), bread];
    stubApi(
      listScreen(
        () => items,
        {
          [`DELETE /api/v1/shopping-list/items/${MILK_ID}`]: () => {
            items = [bread];
            return new Response(null, { status: 204 });
          },
        },
        signedInAs({ id: BEN, displayName: "Ben", role: "child", isAdmin: false }),
      ),
    );
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await menuItems(user);
    await user.click(screen.getByRole("menuitem", { name: "Select items" }));
    await user.click(screen.getByRole("button", { name: "Select all" }));
    expect(screen.getByRole("checkbox", { name: "Select Milk" })).toBeChecked();
    const others = screen.getByRole("checkbox", { name: "Select Bread" });
    expect(others).toBeDisabled();
    expect(others).not.toBeChecked();
    expect(others).toHaveAccessibleDescription(/^Someone else added it/);

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("checkbox", { name: "Milk" })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "List actions" })).toHaveFocus();

    // Deleting the last one they may pick ends selecting too.
    await menuItems(user);
    await user.click(screen.getByRole("menuitem", { name: "Select items" }));
    await user.click(screen.getByRole("button", { name: "Select all" }));
    await user.click(screen.getByRole("button", { name: "Delete 1 item" }));
    const confirm = screen.getByRole("dialog", { name: "Delete 1 item?" });
    await user.click(within(confirm).getByRole("button", { name: "Delete" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(screen.getByRole("button", { name: "List actions" })).toHaveFocus();
  });
});

/** Opens Add several items from the list's menu; answers its field. */
async function openAddSeveral(user: ReturnType<typeof renderApp>["user"]): Promise<HTMLElement> {
  await menuItems(user);
  await user.click(screen.getByRole("menuitem", { name: "Add several items" }));
  const dialog = screen.getByRole("dialog", { name: "Add several items" });
  return within(dialog).getByRole("textbox", { name: "Items, one per line" });
}

describe("adding items", () => {
  it("adds one with more details", async () => {
    let items: ShoppingItem[] = [];
    const calls = stubApi(
      listScreen(() => items, {
        [`POST /api/v1/shopping-list/lists/${LIST_ID}/items`]: (call) => {
          items = [milk({ id: addedId(call), addedBy: ANNA, quantity: 2, unit: "l" })];
          return Response.json(items[0], { status: 201 });
        },
      }),
    );
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await user.type(await screen.findByRole("combobox", { name: "Item name" }), "Milk");
    const moreDetails = screen.getByRole("button", { name: "More details" });
    expect(moreDetails).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("textbox", { name: "Quantity" })).toBeNull();
    await user.click(moreDetails);
    expect(moreDetails).toHaveAttribute("aria-expanded", "true");
    const quantity = screen.getByRole("textbox", { name: "Quantity" });
    await user.clear(quantity);
    await user.type(quantity, "2");
    await user.selectOptions(screen.getByRole("combobox", { name: "Unit" }), "l");
    await user.selectOptions(screen.getByRole("combobox", { name: "Category" }), "Dairy");
    await user.click(screen.getByRole("button", { name: "Add" }));

    // The item shows at once, from the outbox, before the server has it.
    expect(await screen.findByRole("checkbox", { name: "Milk" })).toBeVisible();
    await waitFor(() => {
      expect(calls.some((call) => call.method === "POST")).toBe(true);
    });
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      id: expect.any(String),
      name: "Milk",
      quantity: 2,
      unit: "l",
      category: "dairy",
    });
    expect(quantity).toHaveValue("1");
  });

  it("unfolds the details to say why a quantity it can't read stops the add", async () => {
    const calls = stubApi(listScreen(() => []));
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await user.type(await screen.findByRole("combobox", { name: "Item name" }), "Milk");
    const moreDetails = screen.getByRole("button", { name: "More details" });
    await user.click(moreDetails);
    const quantity = screen.getByRole("textbox", { name: "Quantity" });
    await user.clear(quantity);
    await user.type(quantity, "0");
    await user.click(moreDetails);
    await user.click(screen.getByRole("button", { name: "Add" }));

    expect(moreDetails).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Use 0.001 to 9999.")).toBeVisible();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("adds several at once, one per line, each on its own and a name given again once", async () => {
    let items: ShoppingItem[] = [];
    const calls = stubApi(
      listScreen(() => items, {
        [`POST /api/v1/shopping-list/lists/${LIST_ID}/items`]: (call) => {
          const { name } = z.object({ name: z.string() }).parse(call.body);
          const added = milk({ id: addedId(call), name, addedBy: ANNA, category: "other" });
          items = [...items, added];
          return Response.json(added, { status: 201 });
        },
      }),
    );
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    const names = await openAddSeveral(user);
    await user.type(names, " Eggs {Enter}{Enter}Butter{Enter}eggs{Enter}");
    await user.click(screen.getByRole("button", { name: "Add them all" }));

    expect(await screen.findByRole("checkbox", { name: "Butter" })).toBeVisible();
    expect(screen.getByRole("checkbox", { name: "Eggs" })).toBeVisible();
    // The dialog closes once they are on the list.
    expect(screen.queryByRole("dialog", { name: "Add several items" })).toBeNull();
    expect(names).not.toBeInTheDocument();
    await waitFor(() => {
      expect(calls.filter((call) => call.method === "POST").map((call) => call.body)).toEqual([
        { id: expect.any(String), name: "Eggs" },
        { id: expect.any(String), name: "Butter" },
      ]);
    });
    expect(calls.some((call) => call.path.endsWith("/batch"))).toBe(false);
  });

  it("says when there are more than 50 lines", async () => {
    const calls = stubApi(listScreen(() => []));
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    const names = await openAddSeveral(user);
    await user.click(names);
    await user.paste(Array.from({ length: 51 }, (_, index) => `Item ${index}`).join("\n"));

    expect(names).toHaveAccessibleDescription("That's 51 items; add at most 50 at once.");
    expect(screen.getByRole("button", { name: "Add them all" })).toBeDisabled();
    expect(calls.some((call) => call.path.endsWith("/batch"))).toBe(false);
  });

  it("says when a name is too long, rather than send it", async () => {
    const calls = stubApi(listScreen(() => []));
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);
    const tooLong = "b".repeat(121);

    const names = await openAddSeveral(user);
    await user.click(names);
    await user.paste(`Eggs\n${tooLong}`);

    expect(names).toHaveAccessibleDescription(
      `The name “${tooLong}” is too long; it can have at most 120 characters.`,
    );
    expect(screen.getByRole("button", { name: "Add them all" })).toBeDisabled();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });
});

describe("the category order screen", () => {
  it("is linked from the lists, and moves a category up or down", async () => {
    let categories: CategoryKey[] = [...CATEGORY_KEYS];
    const calls = stubApi({
      ...platform(),
      "GET /api/v1/shopping-list/lists": () => ({ lists: [] }),
      "GET /api/v1/shopping-list/category-order": () => ({ categories }),
      "PUT /api/v1/shopping-list/category-order": (call) => {
        ({ categories } = shoppingCategoryOrderSchema.parse(call.body));
        return { categories };
      },
    });
    const { user } = renderApp("/shopping-list", surfaces);

    await user.click(await screen.findByRole("link", { name: "Category order" }));
    const order = await screen.findByRole("list", { name: "Category order" });
    expect(within(order).getAllByRole("listitem")[0]).toHaveTextContent("Produce");
    expect(screen.getByRole("button", { name: "Move Produce up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move Other down" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Move Dairy up" }));
    await waitFor(() => {
      expect(within(order).getAllByRole("listitem")[0]).toHaveTextContent("Dairy");
    });
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      categories: ["dairy", "produce", ...CATEGORY_KEYS.slice(2)],
    });

    await user.click(screen.getByRole("button", { name: "Move Dairy down" }));
    await waitFor(() => {
      expect(within(order).getAllByRole("listitem")[0]).toHaveTextContent("Produce");
    });
    expect(calls.filter((call) => call.method === "PUT").at(-1)?.body).toEqual({
      categories: [...CATEGORY_KEYS],
    });
  });

  it("is read-only for a member who may only view", async () => {
    stubApi(platform("view"));
    renderApp("/shopping-list/categories", surfaces);

    const order = await screen.findByRole("list", { name: "Category order" });
    expect(within(order).getAllByRole("listitem")).toHaveLength(CATEGORY_KEYS.length);
    expect(within(order).queryByRole("button")).toBeNull();
  });
});

describe("amounts", () => {
  it.each([
    ["en", { quantity: 1, unit: null }, ""],
    ["en", { quantity: 3, unit: null }, "3"],
    ["en", { quantity: 1, unit: "bottle" }, "1 bottle"],
    ["pl", { quantity: 0.5, unit: "kg" }, "0,5 kg"],
    ["pl", { quantity: 2, unit: "bottle" }, "2 butelki"],
    ["pl", { quantity: 5, unit: "bottle" }, "5 butelek"],
    ["pl", { quantity: 1.5, unit: "jar" }, "1,5 słoika"],
  ] as const)("in %s, %o reads %j", (language, item, text) => {
    expect(amountOf(item, i18n.getFixedT(language, "shopping-list"), language)).toBe(text);
  });
});

describe("a member who may only view", () => {
  it("sees no forms, and can't tick", async () => {
    stubApi({
      ...platform("view"),
      "GET /api/v1/shopping-list/lists": () => ({ lists: [list()] }),
      [`GET /api/v1/shopping-list/lists/${LIST_ID}`]: () => ({
        list: list(),
        items: [milk(), bread],
      }),
    });
    const { user } = renderApp("/shopping-list", surfaces);

    await user.click(await screen.findByRole("link", { name: /^Groceries/ }));

    expect(await screen.findByRole("checkbox", { name: "Milk" })).toBeDisabled();
    expect(screen.getByText("View only")).toBeVisible();
    expect(screen.queryByLabelText("Item name")).toBeNull();
    expect(screen.queryByRole("button", { name: "More details" })).toBeNull();
    // Shopping mode changes nothing on the server, so it is theirs too.
    expect(screen.getByRole("button", { name: "Shopping mode" })).toBeEnabled();
    await boughtOpen();
    expect(screen.getByRole("checkbox", { name: "Bread" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Clear bought items" })).toBeNull();
    const menu = await menuItems(user);
    expect(menu).not.toContain("Rename the list");
    expect(menu).not.toContain("Add several items");
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("link", { name: "All lists" }));
    expect(await screen.findByRole("list", { name: "Shopping lists" })).toBeVisible();
    expect(screen.queryByLabelText("List name")).toBeNull();
    expect(screen.queryByRole("button", { name: "New list" })).toBeNull();
  });
});

/** The names of the list menu's items, as a member opening it sees them. */
async function menuItems(user: ReturnType<typeof renderApp>["user"]): Promise<string[]> {
  await user.click(await screen.findByRole("button", { name: "List actions" }));
  const menu = screen.getByRole("menu", { name: "List actions" });
  return within(menu)
    .getAllByRole("menuitem")
    .map((item) => item.textContent);
}

describe("the list menu", () => {
  it.each([
    {
      who: "a member who may only view",
      permission: "view",
      session: {},
      shown: list(),
      items: ["Pin", "Category order", "History and favourites"],
    },
    {
      who: "a Child who didn't make it",
      permission: "edit",
      session: { id: BEN, role: "child", isAdmin: false },
      shown: list(),
      items: [
        "Rename the list",
        "Add several items",
        "Pin",
        "Category order",
        "History and favourites",
        "Archive",
      ],
    },
    {
      who: "a Parent who didn't make it",
      permission: "edit",
      session: { id: BEN, role: "parent", isAdmin: false },
      shown: list(),
      items: [
        "Rename the list",
        "Add several items",
        "Pin",
        "Category order",
        "History and favourites",
        "Archive",
        "Delete the list",
      ],
    },
    {
      who: "the owner of a private list",
      permission: "edit",
      session: { id: ANNA, role: "child", isAdmin: false },
      shown: list({ private: true, pinned: true }),
      items: [
        "Rename the list",
        "Add several items",
        "Unpin",
        "Share with the family",
        "Category order",
        "History and favourites",
        "Archive",
        "Delete the list",
      ],
    },
    {
      who: "an editor of an archived list",
      permission: "edit",
      session: {},
      shown: list({ archivedAt: AT }),
      items: ["Pin", "Category order", "History and favourites", "Restore", "Delete the list"],
    },
  ] as const)(
    "offers $who only what they may do",
    async ({ permission, session, shown, items }) => {
      stubApi({
        ...platform(permission),
        "GET /api/v1/session": () => signedInAs(session),
        [`GET /api/v1/shopping-list/lists/${LIST_ID}`]: () => ({ list: shown, items: [] }),
      });
      const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

      expect(await menuItems(user)).toEqual(items);
    },
  );

  it("splits its groups by dividers, and leads to the category order and the history", async () => {
    stubApi(
      listScreen(() => [], {
        "GET /api/v1/shopping-list/suggestions": () => ({ suggestions: [] }),
      }),
    );
    const { user, router } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await menuItems(user);
    const menu = screen.getByRole("menu", { name: "List actions" });
    expect(within(menu).getAllByRole("separator")).toHaveLength(3);
    await user.click(within(menu).getByRole("menuitem", { name: "Category order" }));
    expect(await screen.findByRole("list", { name: "Category order" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/shopping-list/categories");

    await act(() => router.navigate({ href: `/shopping-list/${LIST_ID}` }));
    await menuItems(user);
    await user.click(screen.getByRole("menuitem", { name: "History and favourites" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "History and favourites" }),
    ).toBeVisible();
    expect(router.state.location.pathname).toBe("/shopping-list/history");
  });

  it("pins the list for the member", async () => {
    let pinned = false;
    const calls = stubApi({
      ...listScreen(() => [], {
        [`GET /api/v1/shopping-list/lists/${LIST_ID}`]: () => ({
          list: list({ pinned }),
          items: [],
        }),
        [`PUT /api/v1/shopping-list/lists/${LIST_ID}/pinned`]: () => {
          pinned = true;
          return list({ pinned });
        },
      }),
      ...platformView(),
    });
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await menuItems(user);
    await user.click(screen.getByRole("menuitem", { name: "Pin" }));

    await waitFor(() => {
      expect(calls.filter((call) => call.method === "PUT")).toHaveLength(1);
    });
    await menuItems(user);
    expect(await screen.findByRole("menuitem", { name: "Unpin" })).toBeInTheDocument();
  });

  it("shares a private list after a confirmation that it can't be undone", async () => {
    let shared = false;
    const calls = stubApi(
      listScreen(() => [], {
        [`GET /api/v1/shopping-list/lists/${LIST_ID}`]: () => ({
          list: list({ private: !shared }),
          items: [],
        }),
        [`PUT /api/v1/shopping-list/lists/${LIST_ID}/shared`]: () => {
          shared = true;
          return list();
        },
      }),
    );
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await menuItems(user);
    await user.click(screen.getByRole("menuitem", { name: "Share with the family" }));
    const confirm = screen.getByRole("dialog", { name: "Share Groceries with the family?" });
    expect(confirm).toHaveAccessibleDescription(
      "Everyone who can see the shopping list will see it and its items. This can't be undone: the list can't be made private again.",
    );
    expect(calls.some((call) => call.method === "PUT")).toBe(false);
    await user.click(within(confirm).getByRole("button", { name: "Share" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(calls.filter((call) => call.method === "PUT")).toHaveLength(1);
    expect(await menuItems(user)).toEqual([
      "Rename the list",
      "Add several items",
      "Pin",
      "Category order",
      "History and favourites",
      "Archive",
      "Delete the list",
    ]);
  });

  it("deletes the list after a confirmation, and goes back to the lists", async () => {
    let deleted = false;
    const calls = stubApi(
      listScreen(() => [milk()], {
        "GET /api/v1/shopping-list/lists": () => ({ lists: [] }),
        [`GET /api/v1/shopping-list/lists/${LIST_ID}`]: () =>
          deleted
            ? problem("/problems/not-found", 404)
            : Response.json({ list: list(), items: [milk()] }),
        [`DELETE /api/v1/shopping-list/lists/${LIST_ID}`]: () => {
          deleted = true;
          return new Response(null, { status: 204 });
        },
      }),
    );
    const { user, router } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await menuItems(user);
    await user.click(screen.getByRole("menuitem", { name: "Delete the list" }));
    const confirm = screen.getByRole("dialog", { name: "Delete Groceries?" });
    expect(confirm).toHaveAccessibleDescription("The list and all its items go for good.");
    await user.click(within(confirm).getByRole("button", { name: "Delete" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Shopping lists" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/shopping-list");
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
  });

  it("goes back to the lists when another member deletes the list", async () => {
    let deleted = false;
    stubApi(
      listScreen(() => [milk()], {
        "GET /api/v1/shopping-list/lists": () => ({ lists: [] }),
        [`GET /api/v1/shopping-list/lists/${LIST_ID}`]: () =>
          deleted
            ? problem("/problems/not-found", 404)
            : Response.json({ list: list(), items: [milk()] }),
      }),
    );
    const { router, queryClient } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    expect(await screen.findByRole("heading", { level: 1, name: "Groceries" })).toBeVisible();
    deleted = true;
    await queryClient.invalidateQueries({ queryKey: shoppingListQueryKey(LIST_ID) });

    expect(await screen.findByRole("heading", { level: 1, name: "Shopping lists" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/shopping-list");
    await waitFor(() => {
      expect(queryClient.getQueryState(shoppingListQueryKey(LIST_ID))).toBeUndefined();
    });
  });
});

describe("an archived list", () => {
  it("says so, and is read-only until restored", async () => {
    let archivedAt: string | null = AT;
    const calls = stubApi(
      listScreen(() => [milk(), bread], {
        [`GET /api/v1/shopping-list/lists/${LIST_ID}`]: () => ({
          list: list({ archivedAt }),
          items: [milk(), bread],
        }),
        [`DELETE /api/v1/shopping-list/lists/${LIST_ID}/archived`]: () => {
          archivedAt = null;
          return list();
        },
      }),
    );
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    const notice = (await screen.findByText("This list is archived.")).closest<HTMLElement>(
      "[role=status]",
    )!;
    expect(notice).toBeVisible();
    expect(await screen.findByRole("checkbox", { name: "Milk" })).toBeDisabled();
    expect(screen.queryByLabelText("Item name")).toBeNull();
    // Not view only: the member may edit, so restore.
    expect(screen.queryByText("View only")).toBeNull();
    await boughtOpen();
    expect(screen.getByRole("checkbox", { name: "Bread" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Clear bought items" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Details of Milk" }));
    const details = screen.getByRole("dialog", { name: "Milk" });
    expect(within(details).queryByRole("button", { name: "Save the item" })).toBeNull();
    expect(within(details).queryByRole("button", { name: "Delete the item" })).toBeNull();
    await user.click(within(details).getByRole("button", { name: "Close" }));
    const menu = await menuItems(user);
    expect(menu).not.toContain("Rename the list");
    expect(menu).not.toContain("Add several items");
    await user.keyboard("{Escape}");

    // Restored from the notice in one click.
    await user.click(within(notice).getByRole("button", { name: "Restore" }));

    expect(await screen.findByRole("combobox", { name: "Item name" })).toBeVisible();
    expect(screen.queryByText("This list is archived.")).toBeNull();
    expect(screen.getByRole("checkbox", { name: "Milk" })).toBeEnabled();
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
  });

  it("offers no Restore in its notice to a member who may only view", async () => {
    stubApi({
      ...listScreen(() => [milk()], {
        [`GET /api/v1/shopping-list/lists/${LIST_ID}`]: () => ({
          list: list({ archivedAt: AT }),
          items: [milk()],
        }),
      }),
      ...platformView(),
    });
    renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    const notice = (await screen.findByText("This list is archived.")).closest<HTMLElement>(
      "[role=status]",
    )!;
    expect(within(notice).queryByRole("button")).toBeNull();
    expect(screen.getByText("View only")).toBeVisible();
  });

  it("says so when a change comes after another member archived it", async () => {
    stubApi(
      listScreen(() => [milk()], {
        [`PUT /api/v1/shopping-list/items/${MILK_ID}/bought`]: () =>
          problem("/problems/list-archived", 409),
      }),
    );
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await user.click(await screen.findByRole("checkbox", { name: "Milk" }));

    // The tick went through the outbox, which drops a change the server can no longer apply.
    expect(await screen.findByText("1 offline change couldn't be applied: Milk")).toBeVisible();
  });
});

describe("the surface's live queries", () => {
  const base = { occurredAt: AT, sequence: 4 };

  it.each([
    listCreatedEvent.type,
    listRenamedEvent.type,
    listShownEvent.type,
    listArchivedEvent.type,
    listRestoredEvent.type,
    listDeletedEvent.type,
  ])("%s makes the lists and that list out of date", (type) => {
    const queriesOf = shoppingListSurface.liveQueries?.[type];
    expect(queriesOf?.({ ...base, type, listId: LIST_ID })).toEqual([
      shoppingListsQueryKey,
      shoppingListQueryKey(LIST_ID),
    ]);
  });

  it.each([
    itemAddedEvent.type,
    itemTickedEvent.type,
    itemUntickedEvent.type,
    itemChangedEvent.type,
    itemDeletedEvent.type,
  ])("%s makes its list and the lists out of date", (type) => {
    const queriesOf = shoppingListSurface.liveQueries?.[type];
    expect(queriesOf?.({ ...base, type, listId: LIST_ID, itemId: MILK_ID })).toEqual(
      expect.arrayContaining([shoppingListQueryKey(LIST_ID), shoppingListsQueryKey]),
    );
    expect(shoppingListQueryKey(LIST_ID)).toEqual(["shopping-list", "list", LIST_ID]);
    expect(shoppingListsQueryKey).toEqual(["shopping-list", "lists"]);
  });

  it("a bought items clear makes its list and the lists out of date", () => {
    const type = boughtItemsClearedEvent.type;
    const queriesOf = shoppingListSurface.liveQueries?.[type];
    expect(queriesOf?.({ ...base, type, listId: LIST_ID })).toEqual([
      shoppingListsQueryKey,
      shoppingListQueryKey(LIST_ID),
    ]);
  });

  it("a category order change makes the order and every list out of date", () => {
    const type = categoryOrderChangedEvent.type;
    const queriesOf = shoppingListSurface.liveQueries?.[type];
    expect(queriesOf?.({ ...base, type })).toEqual([
      ["shopping-list", "category-order"],
      ["shopping-list", "list"],
    ]);
  });

  it("refetches the lists alone for an event it can't read", () => {
    const queriesOf = shoppingListSurface.liveQueries?.[itemAddedEvent.type];
    expect(queriesOf?.({ ...base, type: itemAddedEvent.type, listId: "not-an-id" })).toEqual([
      shoppingListsQueryKey,
    ]);
  });

  it("drops a deleted list's own query, and nothing for any other event", () => {
    const removed = shoppingListSurface.liveRemovedQueries ?? {};
    const type = listDeletedEvent.type;
    expect(Object.keys(removed)).toEqual([type]);
    expect(removed[type]?.({ ...base, type, listId: LIST_ID })).toEqual([
      shoppingListQueryKey(LIST_ID),
    ]);
    expect(removed[type]?.({ ...base, type, listId: "not-an-id" })).toEqual([]);
  });
});

const MILK_ENTRY_ID = "a5b6c7d8-e9f0-4a1b-8c2d-3e4f5a6b7c8d";
const WATER_ENTRY_ID = "b6c7d8e9-f0a1-4b2c-9d3e-4f5a6b7c8d9e";
const BREAD_ENTRY_ID = "c7d8e9f0-a1b2-4c3d-8e4f-5a6b7c8d9e0f";
const WATER_FAVOURITE_ID = "d8e9f0a1-b2c3-4d4e-9f5a-6b7c8d9e0f1a";
const COFFEE_FAVOURITE_ID = "e9f0a1b2-c3d4-4e5f-8a6b-7c8d9e0f1a2b";
const MILK_FAVOURITE_ID = "f0a1b2c3-d4e5-4f6a-9b7c-8d9e0f1a2b3c";

const suggestion = (overrides: Partial<ShoppingSuggestion>): ShoppingSuggestion => ({
  historyId: null,
  favouriteId: null,
  name: "",
  category: "other",
  unit: null,
  lastQuantity: null,
  timesBought: 0,
  lastBoughtAt: null,
  favourite: false,
  ...overrides,
});

/** As the server ranks them: times bought, then last bought; favourites never bought last. */
const familySuggestions: readonly ShoppingSuggestion[] = [
  suggestion({
    historyId: MILK_ENTRY_ID,
    name: "Milk",
    category: "dairy",
    unit: "l",
    lastQuantity: 2,
    timesBought: 5,
    lastBoughtAt: AT,
  }),
  suggestion({
    historyId: WATER_ENTRY_ID,
    favouriteId: WATER_FAVOURITE_ID,
    name: "Mineral water",
    category: "beverages",
    unit: "bottle",
    lastQuantity: 6,
    timesBought: 3,
    lastBoughtAt: AT,
    favourite: true,
  }),
  suggestion({
    historyId: BREAD_ENTRY_ID,
    name: "Bread",
    category: "bakery",
    lastQuantity: 1,
    timesBought: 1,
    lastBoughtAt: AT,
  }),
  suggestion({ favouriteId: COFFEE_FAVOURITE_ID, name: "Coffee", favourite: true }),
];

/** The add field's suggestions, as shown. */
const shownOptions = () =>
  within(screen.getByRole("listbox"))
    .getAllByRole("option")
    .map((option) => option.textContent);

describe("suggestions in the add field", () => {
  it("shows the favourites while empty, filters as the member types, and fills the fields", async () => {
    let items: ShoppingItem[] = [];
    const calls = stubApi(
      listScreen(() => items, {
        "GET /api/v1/shopping-list/suggestions": () => ({ suggestions: familySuggestions }),
        [`POST /api/v1/shopping-list/lists/${LIST_ID}/items`]: (call) => {
          items = [milk({ id: addedId(call), addedBy: ANNA, quantity: 2, unit: "l" })];
          return Response.json(items[0], { status: 201 });
        },
      }),
    );
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    const field = await screen.findByRole("combobox", { name: "Item name" });
    await waitFor(() => {
      expect(calls.some((call) => call.path === "/api/v1/shopping-list/suggestions")).toBe(true);
    });
    await user.click(field);
    await user.keyboard("{ArrowDown}");
    expect(shownOptions()).toEqual(["Mineral water", "Coffee"]);
    expect(
      within(
        within(screen.getByRole("listbox")).getByRole("option", { name: /^Coffee/ }),
      ).getByRole("img", {
        name: "Favourite",
      }),
    ).toBeVisible();

    await user.type(field, " MI");
    expect(shownOptions()).toEqual(["Milk", "Mineral water"]);
    await user.type(field, "n");
    expect(shownOptions()).toEqual(["Mineral water"]);
    await user.clear(field);
    await user.type(field, "mi");
    await user.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Milk" }));

    expect(field).toHaveValue("Milk");
    await user.click(screen.getByRole("button", { name: "More details" }));
    expect(screen.getByRole("textbox", { name: "Quantity" })).toHaveValue("2");
    expect(screen.getByRole("combobox", { name: "Unit" })).toHaveValue("l");
    expect(screen.getByRole("combobox", { name: "Category" })).toHaveValue("dairy");
    await user.click(screen.getByRole("button", { name: "Add" }));

    // The item shows at once, from the outbox, before the server has it.
    expect(await screen.findByRole("checkbox", { name: "Milk" })).toBeVisible();
    await waitFor(() => {
      expect(calls.some((call) => call.method === "POST")).toBe(true);
    });
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      id: expect.any(String),
      name: "Milk",
      quantity: 2,
      unit: "l",
      category: "dairy",
    });
  });
});

describe("the history screen", () => {
  it("is linked from the lists, and stars, unstars and removes for a member who may edit", async () => {
    let suggestions = [...familySuggestions];
    const calls = stubApi({
      ...platform(),
      "GET /api/v1/shopping-list/lists": () => ({ lists: [] }),
      "GET /api/v1/shopping-list/suggestions": () => ({ suggestions }),
      "PUT /api/v1/shopping-list/favourites": () => {
        suggestions = suggestions.map((entry) =>
          entry.name === "Milk"
            ? { ...entry, favourite: true, favouriteId: MILK_FAVOURITE_ID }
            : entry,
        );
        return { id: MILK_FAVOURITE_ID, name: "Milk", starredAt: AT };
      },
      [`DELETE /api/v1/shopping-list/favourites/${COFFEE_FAVOURITE_ID}`]: () => {
        suggestions = suggestions.filter((entry) => entry.name !== "Coffee");
        return new Response(null, { status: 204 });
      },
      [`DELETE /api/v1/shopping-list/history/${BREAD_ENTRY_ID}`]: () => {
        suggestions = suggestions.filter((entry) => entry.name !== "Bread");
        return new Response(null, { status: 204 });
      },
    });
    const { user } = renderApp("/shopping-list", surfaces);

    await user.click(await screen.findByRole("link", { name: "History and favourites" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "History and favourites" }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "All lists" })).toHaveAttribute(
      "href",
      "/shopping-list",
    );
    const favourites = await screen.findByRole("list", { name: "Favourites" });
    expect(
      within(favourites)
        .getAllByRole("listitem")
        .map((row) => row.textContent),
    ).toEqual(["Mineral water", "Coffee"]);
    const history = screen.getByRole("list", { name: "History" });
    const day = new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(AT));
    expect(within(history).getByText(`Bought 5 times, last on ${day}`)).toBeVisible();
    expect(within(history).getByText(`Bought once, last on ${day}`)).toBeVisible();

    await user.click(within(history).getByRole("button", { name: "Star Milk as a favourite" }));
    await waitFor(() => {
      expect(within(favourites).getAllByRole("listitem")).toHaveLength(3);
    });
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({ name: "Milk" });
    expect(
      within(history).getByRole("button", { name: "Remove Milk from favourites" }),
    ).toBeVisible();

    await user.click(
      within(favourites).getByRole("button", { name: "Remove Coffee from favourites" }),
    );
    await waitFor(() => {
      expect(within(favourites).queryByText("Coffee")).toBeNull();
    });

    await user.click(
      within(history).getByRole("button", { name: "Remove Bread from the history" }),
    );
    const confirm = screen.getByRole("dialog", { name: "Remove Bread from the history?" });
    expect(calls.some((call) => call.path.includes("/history/"))).toBe(false);
    await user.click(within(confirm).getByRole("button", { name: "Remove" }));
    await waitFor(() => {
      expect(within(history).queryByText("Bread")).toBeNull();
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual([
      `/api/v1/shopping-list/favourites/${COFFEE_FAVOURITE_ID}`,
      `/api/v1/shopping-list/history/${BREAD_ENTRY_ID}`,
    ]);
  });

  it("is read-only for a member who may only view", async () => {
    stubApi({
      ...platform("view"),
      "GET /api/v1/shopping-list/suggestions": () => ({ suggestions: familySuggestions }),
    });
    renderApp("/shopping-list/history", surfaces);

    const favourites = await screen.findByRole("list", { name: "Favourites" });
    expect(within(favourites).getAllByRole("listitem")).toHaveLength(2);
    expect(
      within(screen.getByRole("list", { name: "History" })).getAllByRole("listitem"),
    ).toHaveLength(3);
    expect(screen.queryByRole("button", { name: /favourite|history/ })).toBeNull();
  });

  it("says when there are no favourites and no history", async () => {
    stubApi({
      ...platform(),
      "GET /api/v1/shopping-list/suggestions": () => ({ suggestions: [] }),
    });
    renderApp("/shopping-list/history", surfaces);

    expect(
      await screen.findByText("No favourites yet. Star an item to have it suggested first."),
    ).toBeVisible();
    expect(
      screen.getByText("Nothing bought yet. Items ticked off on shared lists show here."),
    ).toBeVisible();
  });
});

describe("an item's favourite star", () => {
  it("stars the item's name from its details, and unstars it", async () => {
    let suggestions: ShoppingSuggestion[] = [];
    const calls = stubApi(
      listScreen(() => [milk()], {
        "GET /api/v1/shopping-list/suggestions": () => ({ suggestions }),
        "PUT /api/v1/shopping-list/favourites": () => {
          suggestions = [
            suggestion({ favouriteId: MILK_FAVOURITE_ID, name: "milk ", favourite: true }),
          ];
          return { id: MILK_FAVOURITE_ID, name: "Milk", starredAt: AT };
        },
        [`DELETE /api/v1/shopping-list/favourites/${MILK_FAVOURITE_ID}`]: () => {
          suggestions = [];
          return new Response(null, { status: 204 });
        },
      }),
    );
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Details of Milk" }));
    const details = screen.getByRole("dialog", { name: "Milk" });
    await user.click(await within(details).findByRole("button", { name: "Star as a favourite" }));
    await user.click(
      await within(details).findByRole("button", { name: "Remove from favourites" }),
    );
    expect(
      await within(details).findByRole("button", { name: "Star as a favourite" }),
    ).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({ name: "Milk" });
    expect(calls.some((call) => call.method === "DELETE")).toBe(true);
  });

  it("isn't there for a member who may only view", async () => {
    stubApi({ ...listScreen(() => [milk()]), ...platformView() });
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Details of Milk" }));
    const details = screen.getByRole("dialog", { name: "Milk" });
    expect(await within(details).findByText("Added by Ben")).toBeVisible();
    expect(within(details).queryByRole("button", { name: /favourite/ })).toBeNull();
  });
});

/** Takes the device offline, as both the browser and TanStack's online manager say. */
function goOffline(): void {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  act(() => {
    onlineManager.setOnline(false);
  });
}

/** Brings it back online; the browser's `online` event wakes the outbox sender. */
function goOnline(): void {
  vi.restoreAllMocks();
  act(() => {
    onlineManager.setOnline(true);
    window.dispatchEvent(new Event("online"));
  });
}

/** A request that changed something, as "<method> <path>". */
const changes = (calls: readonly ApiCall[]) =>
  calls.filter((call) => call.method !== "GET").map((call) => `${call.method} ${call.path}`);

describe("offline", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("adds, ticks and edits at once, and sends them in order once back online", async () => {
    let items: ShoppingItem[] = [milk()];
    const calls = stubApi(
      listScreen(() => items, {
        [`PUT /api/v1/shopping-list/items/${MILK_ID}/bought`]: () => {
          items = items.map((item) =>
            item.id === MILK_ID ? { ...item, boughtBy: ANNA, boughtAt: AT } : item,
          );
          return items[0];
        },
        [`PATCH /api/v1/shopping-list/items/${MILK_ID}`]: () => {
          items = items.map((item) => (item.id === MILK_ID ? { ...item, name: "Oat milk" } : item));
          return items[0];
        },
        [`POST /api/v1/shopping-list/lists/${LIST_ID}/items`]: (call) => {
          const added = milk({ id: addedId(call), name: "Eggs", addedBy: ANNA, category: "other" });
          items = [...items, added];
          return Response.json(added, { status: 201 });
        },
      }),
    );
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);
    await screen.findByRole("checkbox", { name: "Milk" });

    goOffline();
    expect(await screen.findByText("You're offline.")).toBeVisible();

    await user.click(screen.getByRole("checkbox", { name: "Milk" }));
    await boughtOpen();
    await waitFor(() => {
      expect(screen.getByRole("checkbox", { name: "Milk" })).toBeChecked();
    });
    await user.click(screen.getByRole("button", { name: "Details of Milk" }));
    const details = screen.getByRole("dialog", { name: "Milk" });
    const name = within(details).getByRole("textbox", { name: "Item name" });
    await user.clear(name);
    await user.type(name, "Oat milk");
    await user.click(within(details).getByRole("button", { name: "Save the item" }));
    // The dialog closes once the edit is in the outbox; until then the page behind it is inert.
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    await user.type(screen.getByRole("combobox", { name: "Item name" }), "Eggs{Enter}");

    expect(await screen.findByRole("checkbox", { name: "Eggs" })).toBeVisible();
    expect(screen.getByRole("checkbox", { name: "Oat milk" })).toBeChecked();
    expect(screen.getAllByRole("img", { name: "Waiting to be sent" })).toHaveLength(2);
    expect(screen.getByText("You're offline · 3 changes to send")).toBeVisible();
    const waiting = await outboxEntries(ANNA);
    expect(waiting.map((entry) => entry.kind)).toEqual(["tick", "edit", "add"]);
    expect(changes(calls)).toEqual([]);

    goOnline();

    await waitFor(() => {
      expect(screen.queryByRole("img", { name: "Waiting to be sent" })).toBeNull();
    });
    expect(screen.queryByText(/^You're offline/)).toBeNull();
    expect(changes(calls)).toEqual([
      `PUT /api/v1/shopping-list/items/${MILK_ID}/bought`,
      `PATCH /api/v1/shopping-list/items/${MILK_ID}`,
      `POST /api/v1/shopping-list/lists/${LIST_ID}/items`,
    ]);
    const sent = calls.filter((call) => call.method !== "GET");
    expect(sent[0]?.headers.get("Idempotency-Key")).toBe(waiting[0]?.changeId);
    expect(sent[1]?.headers.get("Idempotency-Key")).toBe(waiting[1]?.changeId);
    expect(sent[1]?.body).toEqual({ name: "Oat milk" });
    expect(sent[2]?.body).toEqual({ id: waiting[2]?.itemId, name: "Eggs" });
    expect(await outboxEntries(ANNA)).toEqual([]);
  });

  it("disables on a list what needs a connection, and says why", async () => {
    stubApi(
      listScreen(() => [milk(), bread], {
        "GET /api/v1/shopping-list/suggestions": () => ({ suggestions: [] }),
      }),
    );
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);
    await screen.findByRole("checkbox", { name: "Milk" });

    goOffline();

    await boughtOpen();
    const clear = await screen.findByRole("button", { name: "Clear bought items" });
    expect(clear).toBeDisabled();
    expect(clear).toHaveAccessibleDescription("Needs a connection");
    await user.click(screen.getByRole("button", { name: "List actions" }));
    for (const item of ["Rename the list", "Pin", "Archive", "Delete the list"]) {
      const menuItem = screen.getByRole("menuitem", { name: `${item} Needs a connection` });
      expect(menuItem).toHaveAttribute("aria-disabled", "true");
    }
    // Items added offline wait in the outbox; the other screens open as they do from All lists.
    for (const item of ["Add several items", "Category order", "History and favourites"]) {
      expect(screen.getByRole("menuitem", { name: item })).not.toHaveAttribute(
        "aria-disabled",
        "true",
      );
    }
    await user.keyboard("{Escape}");
    // Adding, ticking and editing go in the outbox instead.
    expect(screen.getByRole("checkbox", { name: "Milk" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Add" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Details of Milk" }));
    const details = screen.getByRole("dialog", { name: "Milk" });
    for (const action of ["Delete the item", "Star as a favourite"]) {
      const button = within(details).getByRole("button", { name: action });
      expect(button).toBeDisabled();
      expect(button).toHaveAccessibleDescription("Needs a connection");
    }
    expect(within(details).getByRole("button", { name: "Save the item" })).toBeEnabled();
  });

  it("disables making a list, the category order and the history's actions", async () => {
    stubApi({
      ...platform(),
      "GET /api/v1/shopping-list/lists": () => ({ lists: [list()] }),
      "GET /api/v1/shopping-list/suggestions": () => ({ suggestions: familySuggestions }),
    });
    // Each screen opened online first, so its data is there offline.
    const { user } = renderApp("/shopping-list/history", surfaces);
    await screen.findByRole("button", { name: "Star Milk as a favourite" });
    await user.click(screen.getByRole("link", { name: "All lists" }));
    await user.click(await screen.findByRole("link", { name: "Category order" }));
    await screen.findByRole("list", { name: "Category order" });

    goOffline();

    const moveDown = screen.getByRole("button", { name: "Move Produce down" });
    expect(moveDown).toBeDisabled();
    expect(moveDown).toHaveAccessibleDescription("Needs a connection");

    await user.click(screen.getByRole("link", { name: "All lists" }));
    const make = await screen.findByRole("button", { name: "New list" });
    expect(make).toBeDisabled();
    expect(make).toHaveAccessibleDescription("Needs a connection");

    await user.click(screen.getByRole("link", { name: "History and favourites" }));
    for (const action of [
      "Star Milk as a favourite",
      "Remove Mineral water from favourites",
      "Remove Milk from the history",
    ]) {
      const button = (await screen.findAllByRole("button", { name: action }))[0];
      expect(button).toBeDisabled();
      expect(button).toHaveAccessibleDescription("Needs a connection");
    }
  });

  it("says how many offline changes couldn't be applied, with their items, until dismissed", async () => {
    for (const itemName of ["Ser", "Milk", "Ser"]) {
      await addToOutbox(tickEntry(crypto.randomUUID(), "tick", { itemName }));
    }
    for (const entry of await outboxEntries(ANNA)) {
      await dropFromOutbox(entry, "/problems/not-found", new Date());
    }
    stubApi({ ...platform(), "GET /api/v1/shopping-list/lists": () => ({ lists: [list()] }) });
    const { user } = renderApp("/shopping-list", surfaces);

    expect(
      await screen.findByText("3 offline changes couldn't be applied: Ser and Milk"),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Dismiss" }));

    await waitFor(() => {
      expect(screen.queryByText(/couldn't be applied/)).toBeNull();
    });
  });

  it("deletes an item only once the changes before it are sent", async () => {
    let items: ShoppingItem[] = [milk()];
    // The tick's answer waits until the test lets it go.
    const tickAnswer = Promise.withResolvers<void>();
    const calls = stubApi(
      listScreen(() => items, {
        [`PUT /api/v1/shopping-list/items/${MILK_ID}/bought`]: async () => {
          await tickAnswer.promise;
          return milk({ boughtBy: ANNA, boughtAt: AT });
        },
        [`DELETE /api/v1/shopping-list/items/${MILK_ID}`]: () => {
          items = [];
          return new Response(null, { status: 204 });
        },
      }),
    );
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await user.click(await screen.findByRole("checkbox", { name: "Milk" }));
    await boughtOpen();
    // The tick moves Milk under Bought once it is in the outbox: a click on its row before then
    // could land on the row as it leaves.
    await waitFor(() => {
      expect(screen.getByRole("checkbox", { name: "Milk" })).toBeChecked();
    });
    await user.click(screen.getByRole("button", { name: "Details of Milk" }));
    // The Delete button waits for the session, which a slow run may not have answered yet.
    await user.click(await screen.findByRole("button", { name: "Delete the item" }));
    await user.click(
      within(screen.getByRole("dialog", { name: "Delete Milk?" })).getByRole("button", {
        name: "Delete",
      }),
    );
    await waitFor(() => {
      expect(changes(calls)).toEqual([`PUT /api/v1/shopping-list/items/${MILK_ID}/bought`]);
    });

    tickAnswer.resolve();

    await waitFor(() => {
      expect(changes(calls)).toEqual([
        `PUT /api/v1/shopping-list/items/${MILK_ID}/bought`,
        `DELETE /api/v1/shopping-list/items/${MILK_ID}`,
      ]);
    });
  });
});
