import {
  itemAddedEvent,
  itemTickedEvent,
  itemUntickedEvent,
  listCreatedEvent,
  listRenamedEvent,
  type Member,
  type Permission,
  type ShoppingItem,
  type ShoppingList,
} from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { shoppingListQueryKey, shoppingListsQueryKey } from "./api/shopping-list.ts";
import { surfaces } from "./surfaces.ts";
import { shoppingListSurface } from "./surfaces/shopping-list/shopping-list-surface.tsx";
import { renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const GONE = "2d8b6f30-4e5c-4d7e-8f10-2b3c4d5e6f70";
const LIST_ID = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const OTHER_LIST_ID = "4fad8152-6071-4f90-a132-4d5e6f708192";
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
  ...overrides,
});

const milk = (overrides: Partial<ShoppingItem> = {}): ShoppingItem => ({
  id: MILK_ID,
  name: "Milk",
  addedBy: BEN,
  addedAt: AT,
  boughtBy: null,
  boughtAt: null,
  ...overrides,
});

const bread: ShoppingItem = {
  id: BREAD_ID,
  name: "Bread",
  addedBy: GONE,
  addedAt: AT,
  boughtBy: ANNA,
  boughtAt: AT,
};

/** The server's answers every screen needs, with the member's permission on the module. */
function platform(permission: Permission = "edit"): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({ modules: [{ key: "shopping-list", on: true, permission }] }),
    "GET /api/v1/members": () => ({ members }),
  };
}

it("is the app's registered surface", () => {
  expect(surfaces).toContain(shoppingListSurface);
});

describe("the lists screen", () => {
  it("shows each list with its open item count, and makes a list", async () => {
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
    });
    const { user } = renderApp("/shopping-list", surfaces);

    const shown = await screen.findByRole("list", { name: "Shopping lists" });
    expect(within(shown).getByRole("link", { name: /^Groceries/ })).toHaveAttribute(
      "href",
      `/shopping-list/${LIST_ID}`,
    );
    expect(within(shown).getByText("1 item to buy")).toBeVisible();
    expect(within(shown).getByText("3 items to buy")).toBeVisible();

    const field = screen.getByRole("textbox", { name: "List name" });
    expect(field).toHaveAttribute("maxLength", "80");
    await user.type(field, "  Party  ");
    await user.click(screen.getByRole("button", { name: "Make the list" }));

    expect(await within(shown).findByRole("link", { name: /^Party/ })).toBeVisible();
    expect(within(shown).getByText("0 items to buy")).toBeVisible();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({ name: "Party" });
    expect(field).toHaveValue("");
  });

  it("says when there are no lists yet", async () => {
    stubApi({ ...platform(), "GET /api/v1/shopping-list/lists": () => ({ lists: [] }) });
    renderApp("/shopping-list", surfaces);

    expect(
      await screen.findByText(
        "There are no lists yet. Make the first one and the whole family sees it.",
      ),
    ).toBeVisible();
  });
});

describe("the list screen", () => {
  it("shows who added and bought each item, and ticks one", async () => {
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
    expect(screen.getByRole("link", { name: "All lists" })).toHaveAttribute(
      "href",
      "/shopping-list",
    );
    const rows = within(screen.getByRole("list", { name: "Items" })).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByRole("checkbox", { name: "Milk" })).not.toBeChecked();
    expect(await within(rows[0]!).findByText("Added by Ben")).toBeVisible();
    expect(within(rows[0]!).getByRole("checkbox", { name: "Milk" })).toHaveAccessibleDescription(
      "Added by Ben",
    );
    expect(within(rows[1]!).getByRole("checkbox", { name: "Bread" })).toBeChecked();
    expect(within(rows[1]!).getByText("Added by someone no longer in the family")).toBeVisible();
    expect(within(rows[1]!).getByText("Bought by Anna")).toBeVisible();

    await user.click(screen.getByRole("checkbox", { name: "Milk" }));

    await waitFor(() => {
      expect(screen.getByRole("checkbox", { name: "Milk" })).toBeChecked();
    });
    expect(calls.some((call) => call.method === "PUT")).toBe(true);
    const after = within(screen.getByRole("list", { name: "Items" })).getAllByRole("listitem");
    expect(within(after[1]!).getByText("Bought by Anna")).toBeVisible();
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
      avatarUrl: null,
      birthday: null,
    };
    stubApi({
      ...platform(),
      "GET /api/v1/members": () => ({ members: [...members, cleo] }),
      [`GET /api/v1/shopping-list/lists/${LIST_ID}`]: () => ({
        list: list(),
        items: [milk({ boughtBy: GONE, boughtAt: AT }), bread],
      }),
    });
    renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    const rows = within(await screen.findByRole("list", { name: "Items" })).getAllByRole(
      "listitem",
    );
    expect(await within(rows[0]!).findByText("Bought by Cleo (removed)")).toBeVisible();
    expect(within(rows[1]!).getByText("Added by Cleo (removed)")).toBeVisible();
  });

  it("renames the list and adds an item with Enter", async () => {
    let name = "Groceries";
    let items: ShoppingItem[] = [];
    const calls = stubApi({
      ...platform(),
      [`GET /api/v1/shopping-list/lists/${LIST_ID}`]: () => ({ list: list({ name }), items }),
      [`PATCH /api/v1/shopping-list/lists/${LIST_ID}`]: () => {
        name = "Weekend";
        return list({ name });
      },
      [`POST /api/v1/shopping-list/lists/${LIST_ID}/items`]: () => {
        items = [milk({ addedBy: ANNA })];
        return Response.json(items[0], { status: 201 });
      },
    });
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Rename the list" }));
    const nameField = screen.getByRole("textbox", { name: "List name" });
    await user.clear(nameField);
    await user.type(nameField, "Weekend");
    await user.click(screen.getByRole("button", { name: "Save the name" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Weekend" })).toBeVisible();
    expect(screen.queryByLabelText("List name")).toBeNull();

    const itemField = screen.getByRole("textbox", { name: "Item name" });
    await user.type(itemField, "Milk{Enter}");

    expect(await screen.findByRole("checkbox", { name: "Milk" })).toBeVisible();
    expect(screen.getByText("Added by Anna")).toBeVisible();
    expect(itemField).toHaveValue("");
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({ name: "Weekend" });
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({ name: "Milk" });
  });

  it("says when there is no such list", async () => {
    stubApi(platform());
    renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    expect(await screen.findByRole("alert")).toHaveTextContent("There is no such list.");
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
    expect(screen.getByRole("checkbox", { name: "Bread" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Rename the list" })).toBeNull();
    expect(screen.queryByLabelText("Item name")).toBeNull();

    await user.click(screen.getByRole("link", { name: "All lists" }));
    expect(await screen.findByRole("list", { name: "Shopping lists" })).toBeVisible();
    expect(screen.queryByLabelText("List name")).toBeNull();
    expect(screen.queryByRole("button", { name: "Make the list" })).toBeNull();
  });
});

describe("the surface's live queries", () => {
  const base = { occurredAt: AT, sequence: 4 };

  it.each([listCreatedEvent.type, listRenamedEvent.type])(
    "%s makes the lists and that list out of date",
    (type) => {
      const queriesOf = shoppingListSurface.liveQueries?.[type];
      expect(queriesOf?.({ ...base, type, listId: LIST_ID })).toEqual([
        shoppingListsQueryKey,
        shoppingListQueryKey(LIST_ID),
      ]);
    },
  );

  it.each([itemAddedEvent.type, itemTickedEvent.type, itemUntickedEvent.type])(
    "%s makes its list and the lists out of date",
    (type) => {
      const queriesOf = shoppingListSurface.liveQueries?.[type];
      expect(queriesOf?.({ ...base, type, listId: LIST_ID, itemId: MILK_ID })).toEqual(
        expect.arrayContaining([shoppingListQueryKey(LIST_ID), shoppingListsQueryKey]),
      );
      expect(shoppingListQueryKey(LIST_ID)).toEqual(["shopping-list", "list", LIST_ID]);
      expect(shoppingListsQueryKey).toEqual(["shopping-list", "lists"]);
    },
  );

  it("refetches the lists alone for an event it can't read", () => {
    const queriesOf = shoppingListSurface.liveQueries?.[itemAddedEvent.type];
    expect(queriesOf?.({ ...base, type: itemAddedEvent.type, listId: "not-an-id" })).toEqual([
      shoppingListsQueryKey,
    ]);
  });
});
