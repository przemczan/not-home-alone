import {
  CATEGORY_KEYS,
  boughtItemsClearedEvent,
  categoryOrderChangedEvent,
  itemAddedEvent,
  itemChangedEvent,
  itemDeletedEvent,
  itemTickedEvent,
  itemUntickedEvent,
  listCreatedEvent,
  listRenamedEvent,
  type Member,
  shoppingCategoryOrderSchema,
  shoppingItemSchema,
  type CategoryKey,
  type Permission,
  type ShoppingItem,
  type ShoppingList,
} from "@nothomealone/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { shoppingListQueryKey, shoppingListsQueryKey } from "./api/shopping-list.ts";
import { i18n } from "./shell/i18n.ts";
import { surfaces } from "./surfaces.ts";
import { amountOf } from "./surfaces/shopping-list/item-text.ts";
import { shoppingListSurface } from "./surfaces/shopping-list/shopping-list-surface.tsx";
import { renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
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

/** The server's answers every screen needs, with the member's permission on the module. */
function platform(permission: Permission = "edit"): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({ modules: [{ key: "shopping-list", on: true, permission }] }),
    "GET /api/v1/members": () => ({ members }),
    "GET /api/v1/shopping-list/category-order": () => ({ categories: [...CATEGORY_KEYS] }),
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
    expect(screen.getByRole("link", { name: "All lists" })).toHaveAttribute(
      "href",
      "/shopping-list",
    );
    const dairy = await screen.findByRole("list", { name: "Dairy" });
    expect(within(dairy).getByRole("checkbox", { name: "Milk" })).not.toBeChecked();
    expect(await within(dairy).findByRole("img", { name: "Added by Ben" })).toBeVisible();
    const boughtList = screen.getByRole("list", { name: "Bought" });
    expect(within(boughtList).getByRole("checkbox", { name: "Bread" })).toBeChecked();
    expect(
      within(boughtList).getByRole("img", { name: "Added by someone no longer in the family" }),
    ).toBeVisible();

    await user.click(screen.getByRole("checkbox", { name: "Milk" }));

    await waitFor(() => {
      expect(screen.getByRole("checkbox", { name: "Milk" })).toBeChecked();
    });
    expect(calls.some((call) => call.method === "PUT")).toBe(true);
    expect(screen.queryByRole("list", { name: "Dairy" })).toBeNull();
    expect(
      within(screen.getByRole("list", { name: "Bought" })).getAllByRole("checkbox"),
    ).toHaveLength(2);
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
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    expect(await screen.findByRole("img", { name: "Added by Cleo (removed)" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Details of Milk" }));
    expect(
      within(screen.getByRole("dialog", { name: "Milk" })).getByText("Bought by Cleo (removed)"),
    ).toBeVisible();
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
    expect(await screen.findByRole("img", { name: "Added by Anna" })).toBeVisible();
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

const EGGS_ID = "83e1c596-a4b5-4d34-a576-8192a3b4c5d6";
const APPLES_ID = "94f2d6a7-b5c6-4e45-b687-92a3b4c5d6e7";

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
    expect(calls.some((call) => call.method === "PATCH")).toBe(false);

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
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({
      quantity: 1.5,
      unit: null,
      category: "beverages",
      note: null,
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
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({ note: "Lactose-free" });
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

    expect(quantity).toHaveAccessibleDescription(
      "Give a number above 0 and up to 9999, with at most 3 decimal places.",
    );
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
      modules: [{ key: "shopping-list", on: true, permission: "view" }],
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
    expect(headings).toEqual(["Dairy", "Produce", "Bought"]);
    expect(within(screen.getByRole("list", { name: "Dairy" })).getByText("Milk")).toBeVisible();
  });

  it("hides bought items on request, and remembers it on the device", async () => {
    stubApi(listScreen(() => [milk(), bread]));
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    const toggle = await screen.findByRole("switch", { name: "Show bought items" });
    expect(toggle).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Bread" })).toBeVisible();
    await user.click(toggle);

    expect(screen.queryByRole("checkbox", { name: "Bread" })).toBeNull();
    expect(screen.getByText("1 bought item hidden")).toBeVisible();
    expect(window.localStorage.getItem("nha-shopping-list-show-bought")).toBe("false");

    cleanup();
    renderApp(`/shopping-list/${LIST_ID}`, surfaces);
    expect(await screen.findByRole("switch", { name: "Show bought items" })).not.toBeChecked();
    expect(screen.queryByRole("checkbox", { name: "Bread" })).toBeNull();
  });

  it("in shopping mode, keeps bought items at the bottom and highlights what others add", async () => {
    let items: ShoppingItem[] = [bread, milk()];
    stubApi(listScreen(() => items));
    const { user, queryClient } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await user.click(await screen.findByRole("switch", { name: "Shopping mode" }));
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
    expect(headings.at(-1)).toBe("Bought");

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

    await user.click(await screen.findByRole("button", { name: "Clear bought items" }));
    const confirm = screen.getByRole("dialog", { name: "Clear 2 bought items?" });
    await user.click(within(confirm).getByRole("button", { name: "Clear" }));

    await waitFor(() => {
      expect(screen.queryByRole("list", { name: "Bought" })).toBeNull();
    });
    expect(screen.queryByRole("button", { name: "Clear bought items" })).toBeNull();
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
  });
});

describe("adding items", () => {
  it("adds one with more details", async () => {
    let items: ShoppingItem[] = [];
    const calls = stubApi(
      listScreen(() => items, {
        [`POST /api/v1/shopping-list/lists/${LIST_ID}/items`]: () => {
          items = [milk({ addedBy: ANNA, quantity: 2, unit: "l" })];
          return Response.json(items[0], { status: 201 });
        },
      }),
    );
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await user.type(await screen.findByRole("textbox", { name: "Item name" }), "Milk");
    await user.click(screen.getByText("More details"));
    const quantity = screen.getByRole("textbox", { name: "Quantity" });
    await user.clear(quantity);
    await user.type(quantity, "2");
    await user.selectOptions(screen.getByRole("combobox", { name: "Unit" }), "l");
    await user.selectOptions(screen.getByRole("combobox", { name: "Category" }), "Dairy");
    await user.click(screen.getByRole("button", { name: "Add an item" }));

    expect(await screen.findByRole("checkbox", { name: "Milk" })).toBeVisible();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      name: "Milk",
      quantity: 2,
      unit: "l",
      category: "dairy",
    });
    expect(quantity).toHaveValue("1");
  });

  it("adds several at once, one per line", async () => {
    let items: ShoppingItem[] = [];
    const calls = stubApi(
      listScreen(() => items, {
        [`POST /api/v1/shopping-list/lists/${LIST_ID}/items/batch`]: () => {
          items = [
            milk({ id: EGGS_ID, name: "Eggs", addedBy: ANNA, category: "other" }),
            milk({ name: "Butter", addedBy: ANNA, category: "other" }),
          ];
          return { items };
        },
      }),
    );
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Add several" }));
    const names = screen.getByRole("textbox", { name: "Items, one per line" });
    await user.type(names, " Eggs {Enter}{Enter}Butter{Enter}");
    await user.click(screen.getByRole("button", { name: "Add them all" }));

    expect(await screen.findByRole("checkbox", { name: "Butter" })).toBeVisible();
    expect(calls.find((call) => call.path.endsWith("/batch"))?.body).toEqual({
      names: ["Eggs", "Butter"],
    });
    expect(names).toHaveValue("");
  });

  it("says when there are more than 50 lines", async () => {
    const calls = stubApi(listScreen(() => []));
    const { user } = renderApp(`/shopping-list/${LIST_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Add several" }));
    const names = screen.getByRole("textbox", { name: "Items, one per line" });
    await user.click(names);
    await user.paste(Array.from({ length: 51 }, (_, index) => `Item ${index}`).join("\n"));

    expect(names).toHaveAccessibleDescription("That's 51 items; add at most 50 at once.");
    expect(screen.getByRole("button", { name: "Add them all" })).toBeDisabled();
    expect(calls.some((call) => call.path.endsWith("/batch"))).toBe(false);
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
    expect(screen.getByRole("checkbox", { name: "Bread" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Rename the list" })).toBeNull();
    expect(screen.queryByLabelText("Item name")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add several" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Clear bought items" })).toBeNull();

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
});
