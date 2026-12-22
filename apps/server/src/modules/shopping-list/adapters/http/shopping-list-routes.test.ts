import { randomUUID } from "node:crypto";
import {
  boughtItemsClearedEvent,
  CATEGORY_KEYS,
  categoryOrderChangedEvent,
  CLEAR_BOUGHT_MAX_ITEMS,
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
  problemTypes,
  type ShoppingCategoryOrder,
  type ShoppingItem,
  type ShoppingList,
  type ShoppingListDetails,
} from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import {
  call,
  calls,
  closeShoppingFamilies,
  created,
  expectProblem,
  shoppingFamily,
  switchModule,
  type Call,
} from "./shopping-list-routes.fixtures.ts";

afterEach(closeShoppingFamilies);

/** The twenty-three routes, each on the given list and item; deleting the list comes last. */
function everyRoute(
  listId: string,
  itemId: string,
): { readonly name: string; readonly call: Call; readonly writes: boolean }[] {
  return [
    { name: "listShoppingLists", call: calls.listLists(), writes: false },
    { name: "getShoppingList", call: calls.getList(listId), writes: false },
    { name: "createShoppingList", call: calls.createList("Shop"), writes: true },
    { name: "renameShoppingList", call: calls.renameList(listId, "Party"), writes: true },
    { name: "addShoppingItem", call: calls.addItem(listId, "milk"), writes: true },
    { name: "tickShoppingItem", call: calls.tick(itemId), writes: true },
    { name: "untickShoppingItem", call: calls.untick(itemId), writes: true },
    { name: "addShoppingItems", call: calls.addItems(listId, ["eggs"]), writes: true },
    { name: "editShoppingItem", call: calls.editItem(itemId, { quantity: 2 }), writes: true },
    { name: "deleteShoppingItem", call: calls.deleteItem(itemId), writes: true },
    { name: "clearBoughtShoppingItems", call: calls.clearBought(listId), writes: true },
    { name: "getShoppingCategoryOrder", call: calls.getCategoryOrder(), writes: false },
    {
      name: "changeShoppingCategoryOrder",
      call: calls.changeCategoryOrder(["dairy"]),
      writes: true,
    },
    { name: "shareShoppingList", call: calls.share(listId), writes: true },
    { name: "archiveShoppingList", call: calls.archive(listId), writes: true },
    { name: "restoreShoppingList", call: calls.restore(listId), writes: true },
    { name: "pinShoppingList", call: calls.pin(listId), writes: false },
    { name: "unpinShoppingList", call: calls.unpin(listId), writes: false },
    { name: "getShoppingSuggestions", call: calls.suggestions(), writes: false },
    // The item's id stands in for a history entry's and a favourite's.
    { name: "removeShoppingHistoryEntry", call: calls.removeHistoryEntry(itemId), writes: true },
    { name: "starShoppingFavourite", call: calls.star("milk"), writes: true },
    { name: "unstarShoppingFavourite", call: calls.unstar(itemId), writes: true },
    { name: "deleteShoppingList", call: calls.deleteList(listId), writes: true },
  ];
}

describe("the shopping list routes", () => {
  it("makes, lists, renames and reads lists, oldest first with their open item count", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });

    const weekly = await created<ShoppingList>(call(family, parent, calls.createList("  Weekly ")));
    expect(weekly).toEqual({
      id: expect.any(String),
      name: "Weekly",
      ownerId: parent.member.id,
      createdAt: family.clock.now().toISOString(),
      openItemCount: 0,
      boughtItemCount: 0,
      private: false,
      archivedAt: null,
      pinned: false,
    });
    family.clock.advance({ minutes: 1 });
    // A Child edits too, and two lists may share a name.
    const second = await created<ShoppingList>(call(family, child, calls.createList("Weekly")));
    expect(second.ownerId).toBe(child.member.id);

    await created(call(family, parent, calls.addItem(weekly.id, "milk")));
    const bread = await created<ShoppingItem>(
      call(family, parent, calls.addItem(weekly.id, "bread")),
    );
    await created(call(family, parent, calls.tick(bread.id)), 200);

    const listed = await created<{ lists: ShoppingList[] }>(
      call(family, child, calls.listLists()),
      200,
    );
    expect(listed.lists.map((list) => [list.id, list.openItemCount, list.boughtItemCount])).toEqual(
      [
        [weekly.id, 1, 1],
        [second.id, 0, 0],
      ],
    );

    const renamed = await created<ShoppingList>(
      call(family, child, calls.renameList(weekly.id, " Party ")),
      200,
    );
    expect(renamed).toEqual({ ...weekly, name: "Party", openItemCount: 1, boughtItemCount: 1 });
    const details = await created<ShoppingListDetails>(
      call(family, parent, calls.getList(weekly.id)),
      200,
    );
    expect(details.list).toEqual(renamed);
  });

  it("adds items, and ticks and unticks them, keeping the first buyer", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));

    const milk = await created<ShoppingItem>(call(family, child, calls.addItem(list.id, " milk ")));
    expect(milk).toEqual({
      id: expect.any(String),
      name: "milk",
      quantity: 1,
      unit: null,
      category: "other",
      note: null,
      addedBy: child.member.id,
      addedAt: family.clock.now().toISOString(),
      boughtBy: null,
      boughtAt: null,
    });

    family.clock.advance({ minutes: 5 });
    const tickedAt = family.clock.now().toISOString();
    const ticked = await created<ShoppingItem>(call(family, parent, calls.tick(milk.id)), 200);
    expect(ticked).toEqual({ ...milk, boughtBy: parent.member.id, boughtAt: tickedAt });

    family.clock.advance({ minutes: 1 });
    const again = await created<ShoppingItem>(call(family, child, calls.tick(milk.id)), 200);
    expect(again).toEqual(ticked);

    const unticked = await created<ShoppingItem>(call(family, child, calls.untick(milk.id)), 200);
    expect(unticked).toEqual(milk);
    expect(await created(call(family, child, calls.untick(milk.id)), 200)).toEqual(milk);
  });

  it("gives a list's items unbought first, oldest added first, then bought, last bought first", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const add = async (name: string): Promise<ShoppingItem> => {
      family.clock.advance({ minutes: 1 });
      return created<ShoppingItem>(call(family, parent, calls.addItem(list.id, name)));
    };
    const tickNow = async (item: ShoppingItem): Promise<void> => {
      family.clock.advance({ minutes: 1 });
      await created(call(family, parent, calls.tick(item.id)), 200);
    };
    const eggs = await add("eggs");
    await add("milk");
    const bread = await add("bread");
    await add("jam");
    await tickNow(eggs);
    await tickNow(bread);

    const details = await created<ShoppingListDetails>(
      call(family, parent, calls.getList(list.id)),
      200,
    );
    expect(details.items.map((item) => item.name)).toEqual(["milk", "jam", "bread", "eggs"]);
    expect(details.list.openItemCount).toBe(2);
    expect(details.list.boughtItemCount).toBe(2);
  });

  it("answers an unknown list or item not-found", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const unknown = randomUUID();
    expectProblem(await call(family, parent, calls.getList(unknown)), 404, problemTypes.notFound);
    expectProblem(
      await call(family, parent, calls.renameList(unknown, "x")),
      404,
      problemTypes.notFound,
    );
    expectProblem(
      await call(family, parent, calls.addItem(unknown, "x")),
      404,
      problemTypes.notFound,
    );
    expectProblem(await call(family, parent, calls.tick(unknown)), 404, problemTypes.notFound);
    expectProblem(await call(family, parent, calls.untick(unknown)), 404, problemTypes.notFound);
  });

  it("refuses a name too long or blank once trimmed", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    expectProblem(
      await call(family, parent, calls.createList(" ")),
      400,
      problemTypes.validationFailed,
    );
    expectProblem(
      await call(family, parent, calls.createList("x".repeat(81))),
      400,
      problemTypes.validationFailed,
    );
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    expectProblem(
      await call(family, parent, calls.addItem(list.id, "x".repeat(121))),
      400,
      problemTypes.validationFailed,
    );
  });
});

describe("permissions", () => {
  it("lets view read and refuses it every write", async () => {
    const family = await shoppingFamily({ parent: "edit", child: "view" });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const item = await created<ShoppingItem>(call(family, parent, calls.addItem(list.id, "milk")));

    const routes = everyRoute(list.id, item.id);
    for (const route of routes.filter((each) => !each.writes)) {
      expect((await call(family, child, route.call)).statusCode, route.name).toBe(200);
    }
    for (const route of routes.filter((each) => each.writes)) {
      expectProblem(
        await call(family, child, route.call),
        403,
        problemTypes.modulePermissionTooLow,
      );
    }
  });

  it("refuses none on all twenty-three routes", async () => {
    const family = await shoppingFamily({ parent: "edit", child: "none" });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const item = await created<ShoppingItem>(call(family, parent, calls.addItem(list.id, "milk")));

    for (const route of everyRoute(list.id, item.id)) {
      expectProblem(
        await call(family, child, route.call),
        403,
        problemTypes.modulePermissionTooLow,
      );
    }
  });
});

describe("switched off", () => {
  it("answers all twenty-three routes module-switched-off, and keeps the data for when it is on", async () => {
    const family = await shoppingFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const list = await created<ShoppingList>(call(family, admin, calls.createList("Shop")));
    const item = await created<ShoppingItem>(call(family, admin, calls.addItem(list.id, "milk")));
    const before = await created<ShoppingListDetails>(
      call(family, admin, calls.getList(list.id)),
      200,
    );

    await switchModule(family, admin, false);
    for (const route of everyRoute(list.id, item.id)) {
      expectProblem(await call(family, admin, route.call), 404, problemTypes.moduleSwitchedOff);
    }

    await switchModule(family, admin, true);
    expect(await created(call(family, admin, calls.getList(list.id)), 200)).toEqual(before);
    expect(await created(call(family, admin, calls.listLists()), 200)).toEqual({
      lists: [before.list],
    });
  });
});

describe("a removed member", () => {
  it("leaves the lists and items they made or bought, still naming them, shown as removed", async () => {
    const family = await shoppingFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const milk = await created<ShoppingItem>(call(family, child, calls.addItem(list.id, "milk")));
    await created(call(family, parent, calls.tick(milk.id)), 200);
    await created(call(family, parent, calls.addItem(list.id, "bread")));
    const before = await created<ShoppingListDetails>(
      call(family, admin, calls.getList(list.id)),
      200,
    );

    for (const member of [parent, child]) {
      const removed = await call(family, admin, {
        method: "DELETE",
        url: `/api/v1/members/${member.member.id}`,
      });
      expect(removed.statusCode, removed.body).toBe(204);
    }

    const after = await created<ShoppingListDetails>(
      call(family, admin, calls.getList(list.id)),
      200,
    );
    expect(after).toEqual(before);
    expect(after.list.ownerId).toBe(parent.member.id);
    expect(after.items.find((item) => item.id === milk.id)).toMatchObject({
      addedBy: child.member.id,
      boughtBy: parent.member.id,
    });
    const members = await created<{ members: { id: string; state: string }[] }>(
      call(family, admin, { method: "GET", url: "/api/v1/members" }),
      200,
    );
    for (const member of [parent, child]) {
      expect(members.members.find((each) => each.id === member.member.id)?.state).toBe("removed");
    }
  });
});

describe("another family's rows", () => {
  it("are never listed, and answer not-found by id", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const { sqlite } = family.database;
    const otherFamily = randomUUID();
    const otherMember = randomUUID();
    const otherList = randomUUID();
    const otherItem = randomUUID();
    const at = family.clock.now().getTime();
    sqlite.prepare("INSERT INTO families (id, created_at) VALUES (?, ?)").run(otherFamily, at);
    sqlite
      .prepare(
        "INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour) VALUES (?, ?, 'stranger', 'Stranger', 'parent', 1, ?, 'red')",
      )
      .run(otherMember, otherFamily, at);
    sqlite
      .prepare(
        "INSERT INTO shopping_lists (id, family_id, name, owner_id, created_at, updated_at) VALUES (?, ?, 'Theirs', ?, ?, ?)",
      )
      .run(otherList, otherFamily, otherMember, at, at);
    sqlite
      .prepare(
        "INSERT INTO shopping_items (id, family_id, list_id, name, added_by, added_at, updated_at) VALUES (?, ?, ?, 'caviar', ?, ?, ?)",
      )
      .run(otherItem, otherFamily, otherList, otherMember, at, at);

    expect(await created(call(family, parent, calls.listLists()), 200)).toEqual({ lists: [] });
    for (const route of everyRoute(otherList, otherItem)) {
      // These name no list or item of theirs.
      if (
        [
          "listShoppingLists",
          "createShoppingList",
          "getShoppingCategoryOrder",
          "changeShoppingCategoryOrder",
          "getShoppingSuggestions",
          "starShoppingFavourite",
        ].includes(route.name)
      ) {
        continue;
      }
      expectProblem(await call(family, parent, route.call), 404, problemTypes.notFound);
    }
    // Nothing of theirs changed.
    expect(
      sqlite.prepare("SELECT name, bought_by FROM shopping_items WHERE id = ?").get(otherItem),
    ).toEqual({ name: "caviar", bought_by: null });
    expect(sqlite.prepare("SELECT name FROM shopping_lists WHERE id = ?").get(otherList)).toEqual({
      name: "Theirs",
    });
    expect(
      sqlite.prepare("SELECT count(*) AS n FROM shopping_items WHERE list_id = ?").get(otherList),
    ).toEqual({ n: 1 });
  });
});

describe("live events", () => {
  it("publishes each change with its ids to everyone with view, and none for a repeat", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const toModule = { audience: { kind: "module" } };

    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    await created(call(family, parent, calls.renameList(list.id, "Party")), 200);
    const item = await created<ShoppingItem>(call(family, parent, calls.addItem(list.id, "milk")));
    await created(call(family, parent, calls.tick(item.id)), 200);
    await created(call(family, parent, calls.tick(item.id)), 200);
    await created(call(family, parent, calls.untick(item.id)), 200);
    await created(call(family, parent, calls.untick(item.id)), 200);
    // Reads publish nothing.
    await created(call(family, parent, calls.listLists()), 200);
    await created(call(family, parent, calls.getList(list.id)), 200);

    expect(family.published).toEqual([
      { event: { type: listCreatedEvent.type, listId: list.id }, options: toModule },
      { event: { type: listRenamedEvent.type, listId: list.id }, options: toModule },
      {
        event: { type: itemAddedEvent.type, listId: list.id, itemId: item.id },
        options: toModule,
      },
      {
        event: { type: itemTickedEvent.type, listId: list.id, itemId: item.id },
        options: toModule,
      },
      {
        event: { type: itemUntickedEvent.type, listId: list.id, itemId: item.id },
        options: toModule,
      },
    ]);
  });

  it("publishes nothing for a change refused", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    expectProblem(
      await call(family, parent, calls.addItem(randomUUID(), "milk")),
      404,
      problemTypes.notFound,
    );
    expect(family.published).toEqual([]);
  });
});

describe("item fields", () => {
  it("adds an item with its fields, and gives them back on the list", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const flour = await created<ShoppingItem>(
      call(
        family,
        parent,
        calls.addItem(list.id, "flour", {
          quantity: 0.5,
          unit: "kg",
          category: "pantry",
          note: " wholemeal ",
        }),
      ),
    );
    expect(flour).toMatchObject({
      quantity: 0.5,
      unit: "kg",
      category: "pantry",
      note: "wholemeal",
    });
    const details = await created<ShoppingListDetails>(
      call(family, parent, calls.getList(list.id)),
      200,
    );
    expect(details.items).toEqual([flour]);
    expectProblem(
      await call(family, parent, calls.addItem(list.id, "x", { quantity: 0.0001 })),
      400,
      problemTypes.validationFailed,
    );
    expectProblem(
      await call(family, parent, calls.addItem(list.id, "x", { unit: "litre" })),
      400,
      problemTypes.validationFailed,
    );
  });

  it("edits one field at a time, null clears the unit or the note, and an empty body is refused", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const milk = await created<ShoppingItem>(
      call(family, parent, calls.addItem(list.id, "milk", { unit: "l", note: "cold" })),
    );

    // A Child edits another member's item too: edit is all it needs.
    const quantity = await created<ShoppingItem>(
      call(family, child, calls.editItem(milk.id, { quantity: 2 })),
      200,
    );
    expect(quantity).toEqual({ ...milk, quantity: 2 });
    const category = await created<ShoppingItem>(
      call(family, child, calls.editItem(milk.id, { category: "dairy" })),
      200,
    );
    expect(category).toEqual({ ...quantity, category: "dairy" });
    const cleared = await created<ShoppingItem>(
      call(family, parent, calls.editItem(milk.id, { unit: null, note: null })),
      200,
    );
    expect(cleared).toEqual({ ...category, unit: null, note: null });
    const renamed = await created<ShoppingItem>(
      call(family, parent, calls.editItem(milk.id, { name: " oat milk " })),
      200,
    );
    expect(renamed).toEqual({ ...cleared, name: "oat milk" });

    expectProblem(
      await call(family, parent, calls.editItem(milk.id, {})),
      400,
      problemTypes.validationFailed,
    );
    expectProblem(
      await call(family, parent, calls.editItem(milk.id, { category: "toys" })),
      400,
      problemTypes.validationFailed,
    );
    expectProblem(
      await call(family, parent, calls.editItem(milk.id, { quantity: 10_000 })),
      400,
      problemTypes.validationFailed,
    );
  });
});

describe("deleting an item", () => {
  it("lets its owner, a Parent or an admin delete it, and answers not-found after", async () => {
    const family = await shoppingFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));

    for (const [owner, deleter] of [
      [child, child],
      [child, parent],
      [child, admin],
    ] as const) {
      const item = await created<ShoppingItem>(call(family, owner, calls.addItem(list.id, "jam")));
      const deleted = await call(family, deleter, calls.deleteItem(item.id));
      expect(deleted.statusCode, deleted.body).toBe(204);
      for (const after of [
        calls.tick(item.id),
        calls.untick(item.id),
        calls.editItem(item.id, { quantity: 3 }),
        calls.deleteItem(item.id),
      ]) {
        expectProblem(await call(family, deleter, after), 404, problemTypes.notFound);
      }
    }
    const details = await created<ShoppingListDetails>(
      call(family, parent, calls.getList(list.id)),
      200,
    );
    expect(details.items).toEqual([]);
  });

  it("refuses a Child deleting another member's item as forbidden", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const otherChild = await family.makeSignedInMember({ role: "child" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    for (const owner of [parent, otherChild]) {
      const item = await created<ShoppingItem>(call(family, owner, calls.addItem(list.id, "jam")));
      expectProblem(
        await call(family, child, calls.deleteItem(item.id)),
        403,
        problemTypes.forbidden,
      );
    }
    const details = await created<ShoppingListDetails>(
      call(family, parent, calls.getList(list.id)),
      200,
    );
    expect(details.items).toHaveLength(2);
  });

  it("refuses a view-only member even their own item", async () => {
    const family = await shoppingFamily({ parent: "edit", child: "view" });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const item = await created<ShoppingItem>(call(family, parent, calls.addItem(list.id, "jam")));
    expectProblem(
      await call(family, child, calls.deleteItem(item.id)),
      403,
      problemTypes.modulePermissionTooLow,
    );
  });
});

describe("clearing bought items", () => {
  it("clears every bought item of the list, other members' too, and keeps unbought ones", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const other = await created<ShoppingList>(call(family, parent, calls.createList("Other")));
    const parentsItem = await created<ShoppingItem>(
      call(family, parent, calls.addItem(list.id, "milk")),
    );
    const childsItem = await created<ShoppingItem>(
      call(family, child, calls.addItem(list.id, "jam")),
    );
    const open = await created<ShoppingItem>(call(family, parent, calls.addItem(list.id, "eggs")));
    const elsewhere = await created<ShoppingItem>(
      call(family, parent, calls.addItem(other.id, "bread")),
    );
    for (const item of [parentsItem, childsItem, elsewhere]) {
      await created(call(family, parent, calls.tick(item.id)), 200);
    }

    // A Child clears a Parent's bought item too: clearing needs edit only.
    expect(await created(call(family, child, calls.clearBought(list.id)), 200)).toEqual({
      clearedCount: 2,
    });
    expect(await created(call(family, child, calls.clearBought(list.id)), 200)).toEqual({
      clearedCount: 0,
    });

    const details = await created<ShoppingListDetails>(
      call(family, parent, calls.getList(list.id)),
      200,
    );
    expect(details.items.map((item) => item.id)).toEqual([open.id]);
    const otherDetails = await created<ShoppingListDetails>(
      call(family, parent, calls.getList(other.id)),
      200,
    );
    expect(otherDetails.items.map((item) => item.id)).toEqual([elsewhere.id]);
    expectProblem(
      await call(family, parent, calls.tick(childsItem.id)),
      404,
      problemTypes.notFound,
    );
  });

  it("clears only the items named that are still bought on the list", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const other = await created<ShoppingList>(call(family, parent, calls.createList("Other")));
    const add = async (listId: string, name: string) =>
      created<ShoppingItem>(call(family, parent, calls.addItem(listId, name)));
    const chosen = await add(list.id, "milk");
    const unticked = await add(list.id, "jam");
    const tickedMeanwhile = await add(list.id, "eggs");
    const elsewhere = await add(other.id, "bread");
    for (const item of [chosen, unticked, tickedMeanwhile, elsewhere]) {
      await created(call(family, parent, calls.tick(item.id)), 200);
    }
    // Unticked after the member chose it: it stays, unbought.
    await created(call(family, parent, calls.untick(unticked.id)), 200);

    const named = [chosen.id, unticked.id, elsewhere.id, randomUUID()];
    expect(await created(call(family, parent, calls.clearBought(list.id, named)), 200)).toEqual({
      clearedCount: 1,
    });

    const details = await created<ShoppingListDetails>(
      call(family, parent, calls.getList(list.id)),
      200,
    );
    expect(details.items.map((item) => item.id).toSorted()).toEqual(
      [unticked.id, tickedMeanwhile.id].toSorted(),
    );
    const otherDetails = await created<ShoppingListDetails>(
      call(family, parent, calls.getList(other.id)),
      200,
    );
    expect(otherDetails.items.map((item) => item.id)).toEqual([elsewhere.id]);
    expectProblem(
      await call(
        family,
        parent,
        calls.clearBought(
          list.id,
          Array.from({ length: CLEAR_BOUGHT_MAX_ITEMS + 1 }, () => randomUUID()),
        ),
      ),
      400,
      problemTypes.validationFailed,
    );
  });
});

describe("quick add", () => {
  it("adds each name once with the defaults, dropping empty names and repeats", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));

    const added = await created<{ items: ShoppingItem[] }>(
      call(family, parent, calls.addItems(list.id, [" milk", "", "Bread", "MILK ", "  ", "eggs"])),
      200,
    );
    expect(added.items.map((item) => item.name)).toEqual(["milk", "Bread", "eggs"]);
    for (const item of added.items) {
      expect(item).toMatchObject({
        quantity: 1,
        unit: null,
        category: "other",
        note: null,
        addedBy: parent.member.id,
        boughtBy: null,
      });
    }
    expect(family.published.slice(1)).toEqual(
      added.items.map((item) => ({
        event: { type: itemAddedEvent.type, listId: list.id, itemId: item.id },
        options: { audience: { kind: "module" } },
      })),
    );
  });

  it("refuses more than 50 names, no name left, or a name too long, adding none", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const names = Array.from({ length: 51 }, (_, index) => `item ${String(index)}`);
    expectProblem(
      await call(family, parent, calls.addItems(list.id, names)),
      400,
      problemTypes.validationFailed,
    );
    expectProblem(
      await call(family, parent, calls.addItems(list.id, ["", "  "])),
      400,
      problemTypes.validationFailed,
    );
    expectProblem(
      await call(family, parent, calls.addItems(list.id, ["milk", "x".repeat(121)])),
      400,
      problemTypes.validationFailed,
    );
    expectProblem(
      await call(family, parent, calls.addItems(randomUUID(), ["milk"])),
      404,
      problemTypes.notFound,
    );
    const details = await created<ShoppingListDetails>(
      call(family, parent, calls.getList(list.id)),
      200,
    );
    expect(details.items).toEqual([]);
    expect(family.published).toHaveLength(1);
  });
});

describe("the category order", () => {
  it("starts as the default, is changed and read back with missing keys at the end", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });

    expect(
      await created<ShoppingCategoryOrder>(call(family, child, calls.getCategoryOrder()), 200),
    ).toEqual({ categories: [...CATEGORY_KEYS] });

    const expected = [
      "household",
      "dairy",
      ...CATEGORY_KEYS.filter((key) => key !== "household" && key !== "dairy"),
    ];
    expect(
      await created(call(family, child, calls.changeCategoryOrder(["household", "dairy"])), 200),
    ).toEqual({ categories: expected });
    expect(await created(call(family, parent, calls.getCategoryOrder()), 200)).toEqual({
      categories: expected,
    });

    for (const bad of [
      ["household", "toys"],
      ["dairy", "produce", "dairy"],
    ]) {
      expectProblem(
        await call(family, parent, calls.changeCategoryOrder(bad)),
        400,
        problemTypes.validationFailed,
      );
    }
    expect(await created(call(family, parent, calls.getCategoryOrder()), 200)).toEqual({
      categories: expected,
    });
  });

  it("groups a list's unbought items by it", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const add = async (name: string, category: string): Promise<void> => {
      family.clock.advance({ minutes: 1 });
      await created(call(family, parent, calls.addItem(list.id, name, { category })));
    };
    await add("soap", "household");
    await add("apples", "produce");
    await add("jam", "other");
    await add("milk", "dairy");
    await add("pears", "produce");
    const names = async (): Promise<string[]> =>
      (
        await created<ShoppingListDetails>(call(family, parent, calls.getList(list.id)), 200)
      ).items.map((item) => item.name);

    expect(await names()).toEqual(["apples", "pears", "milk", "soap", "jam"]);
    await created(call(family, parent, calls.changeCategoryOrder(["other", "household"])), 200);
    expect(await names()).toEqual(["jam", "soap", "apples", "pears", "milk"]);
  });
});

describe("live events for item fields, deleting, clearing and the category order", () => {
  it("publishes each change, and none for a change that alters nothing or is refused", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const toModule = { audience: { kind: "module" } };
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const milk = await created<ShoppingItem>(call(family, parent, calls.addItem(list.id, "milk")));
    const jam = await created<ShoppingItem>(call(family, parent, calls.addItem(list.id, "jam")));
    await created(call(family, parent, calls.tick(jam.id)), 200);
    family.published.splice(0);

    await created(call(family, parent, calls.editItem(milk.id, { quantity: 2 })), 200);
    // The same values again change nothing.
    await created(
      call(family, parent, calls.editItem(milk.id, { quantity: 2, name: "milk" })),
      200,
    );
    // Refused: a Child deleting a Parent's item, and a bad order.
    expectProblem(
      await call(family, child, calls.deleteItem(milk.id)),
      403,
      problemTypes.forbidden,
    );
    expectProblem(
      await call(family, parent, calls.changeCategoryOrder(["toys"])),
      400,
      problemTypes.validationFailed,
    );
    await created(call(family, parent, calls.clearBought(list.id)), 200);
    await created(call(family, parent, calls.clearBought(list.id)), 200);
    await created(call(family, parent, calls.changeCategoryOrder(["dairy"])), 200);
    // The same order again, here as the full order it reads as, changes nothing.
    await created(
      call(
        family,
        parent,
        calls.changeCategoryOrder(["dairy", ...CATEGORY_KEYS.filter((key) => key !== "dairy")]),
      ),
      200,
    );
    expect((await call(family, parent, calls.deleteItem(milk.id))).statusCode).toBe(204);
    await created(call(family, parent, calls.getCategoryOrder()), 200);

    expect(family.published).toEqual([
      {
        event: { type: itemChangedEvent.type, listId: list.id, itemId: milk.id },
        options: toModule,
      },
      { event: { type: boughtItemsClearedEvent.type, listId: list.id }, options: toModule },
      { event: { type: categoryOrderChangedEvent.type }, options: toModule },
      {
        event: { type: itemDeletedEvent.type, listId: list.id, itemId: milk.id },
        options: toModule,
      },
    ]);
  });
});

/** The routes that name one list or item, of {@link everyRoute}: the ones a hidden list answers. */
const LIST_AND_ITEM_ROUTES = new Set([
  "getShoppingList",
  "renameShoppingList",
  "addShoppingItem",
  "tickShoppingItem",
  "untickShoppingItem",
  "addShoppingItems",
  "editShoppingItem",
  "deleteShoppingItem",
  "clearBoughtShoppingItems",
  "shareShoppingList",
  "archiveShoppingList",
  "restoreShoppingList",
  "pinShoppingList",
  "unpinShoppingList",
  "deleteShoppingList",
]);

describe("a private list", () => {
  it("is seen and changed by its owner alone: anyone else, a Parent or an admin, gets not-found", async () => {
    const family = await shoppingFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const owner = await family.makeSignedInMember({ role: "child" });
    const other = await family.makeSignedInMember({ role: "child" });
    const shared = await created<ShoppingList>(call(family, parent, calls.createList("Family")));
    family.clock.advance({ minutes: 1 });
    const gifts = await created<ShoppingList>(
      call(family, owner, calls.createList("Gifts", { private: true })),
    );
    expect(gifts).toMatchObject({ private: true, archivedAt: null, pinned: false });
    const item = await created<ShoppingItem>(call(family, owner, calls.addItem(gifts.id, "book")));
    const before = await created<ShoppingListDetails>(
      call(family, owner, calls.getList(gifts.id)),
      200,
    );

    const ownLists = await created<{ lists: ShoppingList[] }>(
      call(family, owner, calls.listLists()),
      200,
    );
    expect(ownLists.lists.map((list) => list.id)).toEqual([shared.id, gifts.id]);
    for (const member of [other, parent, admin]) {
      const theirs = await created<{ lists: ShoppingList[] }>(
        call(family, member, calls.listLists()),
        200,
      );
      expect(theirs.lists.map((list) => list.id)).toEqual([shared.id]);
      for (const route of everyRoute(gifts.id, item.id)) {
        if (!LIST_AND_ITEM_ROUTES.has(route.name)) continue;
        expectProblem(await call(family, member, route.call), 404, problemTypes.notFound);
      }
    }

    expect(await created(call(family, owner, calls.getList(gifts.id)), 200)).toEqual(before);
  });

  it("is shared by its owner alone, one way, and a shared list stays as it is", async () => {
    const family = await shoppingFamily();
    const owner = await family.makeSignedInMember({ role: "child" });
    const other = await family.makeSignedInMember({ role: "parent" });
    const gifts = await created<ShoppingList>(
      call(family, owner, calls.createList("Gifts", { private: true })),
    );
    const familyList = await created<ShoppingList>(call(family, other, calls.createList("Family")));

    // Another member with edit can't share it, nor even find it while it is private.
    expectProblem(await call(family, other, calls.share(gifts.id)), 404, problemTypes.notFound);
    family.clock.advance({ minutes: 1 });
    const shared = await created<ShoppingList>(call(family, owner, calls.share(gifts.id)), 200);
    expect(shared).toEqual({ ...gifts, private: false });
    expect(await created(call(family, owner, calls.share(gifts.id)), 200)).toEqual(shared);
    // Now shared, it is the family's, but sharing stays the owner's.
    expect(await created(call(family, other, calls.getList(gifts.id)), 200)).toMatchObject({
      list: shared,
    });
    expectProblem(await call(family, other, calls.share(gifts.id)), 403, problemTypes.forbidden);
    expectProblem(
      await call(family, owner, calls.share(familyList.id)),
      403,
      problemTypes.forbidden,
    );
  });
});

describe("an archived list", () => {
  it("refuses every item write and a rename as list-archived until it is restored", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const milk = await created<ShoppingItem>(call(family, parent, calls.addItem(list.id, "milk")));
    const jam = await created<ShoppingItem>(call(family, parent, calls.addItem(list.id, "jam")));
    await created(call(family, parent, calls.tick(jam.id)), 200);

    family.clock.advance({ minutes: 1 });
    const archivedAt = family.clock.now().toISOString();
    const archived = await created<ShoppingList>(call(family, parent, calls.archive(list.id)), 200);
    expect(archived).toEqual({ ...list, archivedAt, openItemCount: 1, boughtItemCount: 1 });
    family.clock.advance({ minutes: 1 });
    expect(await created(call(family, parent, calls.archive(list.id)), 200)).toEqual(archived);
    const before = await created<ShoppingListDetails>(
      call(family, parent, calls.getList(list.id)),
      200,
    );

    for (const refused of [
      calls.renameList(list.id, "Party"),
      calls.addItem(list.id, "eggs"),
      calls.addItems(list.id, ["eggs"]),
      calls.editItem(milk.id, { quantity: 2 }),
      calls.tick(milk.id),
      calls.untick(jam.id),
      calls.deleteItem(milk.id),
      calls.clearBought(list.id),
    ]) {
      expectProblem(await call(family, parent, refused), 409, problemTypes.listArchived);
    }
    expect(await created(call(family, parent, calls.getList(list.id)), 200)).toEqual(before);
    const listed = await created<{ lists: ShoppingList[] }>(
      call(family, parent, calls.listLists()),
      200,
    );
    expect(listed.lists).toEqual([archived]);
    // Pinning still works on it.
    await created(call(family, parent, calls.pin(list.id)), 200);

    const restored = await created<ShoppingList>(call(family, parent, calls.restore(list.id)), 200);
    expect(restored).toEqual({ ...archived, archivedAt: null, pinned: true });
    expect(await created(call(family, parent, calls.restore(list.id)), 200)).toEqual(restored);
    await created(call(family, parent, calls.addItem(list.id, "eggs")));
    await created(call(family, parent, calls.renameList(list.id, "Party")), 200);
  });
});

describe("deleting a list", () => {
  it("lets its owner, a Parent or an admin delete it with its items, archived or not", async () => {
    const family = await shoppingFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });

    for (const deleter of [child, parent, admin]) {
      const list = await created<ShoppingList>(call(family, child, calls.createList("Shop")));
      const item = await created<ShoppingItem>(call(family, child, calls.addItem(list.id, "x")));
      await created(call(family, child, calls.archive(list.id)), 200);
      expect((await call(family, deleter, calls.deleteList(list.id))).statusCode).toBe(204);
      expectProblem(await call(family, child, calls.getList(list.id)), 404, problemTypes.notFound);
      expectProblem(await call(family, child, calls.tick(item.id)), 404, problemTypes.notFound);
      expectProblem(
        await call(family, deleter, calls.deleteList(list.id)),
        404,
        problemTypes.notFound,
      );
    }
    expect(await created(call(family, child, calls.listLists()), 200)).toEqual({ lists: [] });
  });

  it("lets an admin delete their own list with items ticked, unticked, pinned and in the history", async () => {
    const family = await shoppingFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const list = await created<ShoppingList>(call(family, admin, calls.createList("Shop")));
    const milk = await created<ShoppingItem>(call(family, admin, calls.addItem(list.id, "milk")));
    const eggs = await created<ShoppingItem>(call(family, admin, calls.addItem(list.id, "eggs")));
    await created(call(family, admin, calls.tick(milk.id, randomUUID())), 200);
    await created(call(family, admin, calls.tick(eggs.id, randomUUID())), 200);
    await created(call(family, admin, calls.untick(eggs.id, randomUUID())), 200);
    await created(call(family, admin, calls.pin(list.id)), 200);
    await created(call(family, admin, calls.star("milk")), 200);

    expect((await call(family, admin, calls.deleteList(list.id))).statusCode).toBe(204);
    expectProblem(await call(family, admin, calls.getList(list.id)), 404, problemTypes.notFound);
    expect(await created(call(family, admin, calls.listLists()), 200)).toEqual({ lists: [] });
    // The family's history and favourites outlive the list they were bought from.
    const suggestions = await created<{ readonly suggestions: readonly { name: string }[] }>(
      call(family, admin, calls.suggestions()),
      200,
    );
    expect(suggestions.suggestions.map((each) => each.name)).toContain("milk");
  });

  it("refuses a Child deleting another member's list as forbidden", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));

    expectProblem(
      await call(family, child, calls.deleteList(list.id)),
      403,
      problemTypes.forbidden,
    );
    expect(await created(call(family, child, calls.getList(list.id)), 200)).toMatchObject({
      list,
    });
    expect(family.published.map((each) => each.event.type)).toEqual([listCreatedEvent.type]);
  });
});

/** A change as the mobile app's generated client sent one: `Content-Type: application/json`, no bytes. */
function asJson(request: Call): Call {
  return { ...request, headers: { ...request.headers, "content-type": "application/json" } };
}

describe("a change with no body sent as JSON", () => {
  it("ticks, unticks, pins, archives, restores and deletes a list as with no media type", async () => {
    const family = await shoppingFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const list = await created<ShoppingList>(call(family, admin, calls.createList("Shop")));
    const milk = await created<ShoppingItem>(call(family, admin, calls.addItem(list.id, "milk")));

    const ticked = await created<ShoppingItem>(
      call(family, admin, asJson(calls.tick(milk.id, randomUUID()))),
      200,
    );
    expect(ticked.boughtBy).toBe(admin.member.id);
    const unticked = await created<ShoppingItem>(
      call(family, admin, asJson(calls.untick(milk.id, randomUUID()))),
      200,
    );
    expect(unticked).toEqual(milk);
    await created(call(family, admin, asJson(calls.tick(milk.id))), 200);
    await created(call(family, admin, asJson(calls.pin(list.id))), 200);
    await created(call(family, admin, asJson(calls.archive(list.id))), 200);
    await created(call(family, admin, asJson(calls.restore(list.id))), 200);
    expect((await call(family, admin, asJson(calls.deleteList(list.id)))).statusCode).toBe(204);
    expectProblem(await call(family, admin, calls.getList(list.id)), 404, problemTypes.notFound);
  });

  it("still refuses a route that needs a body", async () => {
    const family = await shoppingFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const list = await created<ShoppingList>(call(family, admin, calls.createList("Shop")));

    const rename = asJson({ method: "PATCH", url: `/api/v1/shopping-list/lists/${list.id}` });
    expectProblem(await call(family, admin, rename), 400, problemTypes.validationFailed);
  });
});

describe("pinning a list", () => {
  it("needs only view, is each member's own, changes nothing twice and tells no one", async () => {
    const family = await shoppingFamily({ parent: "edit", child: "view" });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    family.published.splice(0);

    const pinned = await created<ShoppingList>(call(family, child, calls.pin(list.id)), 200);
    expect(pinned).toEqual({ ...list, pinned: true });
    expect(await created(call(family, child, calls.pin(list.id)), 200)).toEqual(pinned);
    expect(await created(call(family, child, calls.listLists()), 200)).toEqual({
      lists: [pinned],
    });
    expect(await created(call(family, child, calls.getList(list.id)), 200)).toMatchObject({
      list: pinned,
    });
    expect(await created(call(family, parent, calls.listLists()), 200)).toEqual({ lists: [list] });
    expect(await created(call(family, parent, calls.getList(list.id)), 200)).toMatchObject({
      list,
    });

    expect(await created(call(family, child, calls.unpin(list.id)), 200)).toEqual(list);
    expect(await created(call(family, child, calls.unpin(list.id)), 200)).toEqual(list);
    expect(family.published).toEqual([]);
  });
});

describe("live events of private, shared, archived and deleted lists", () => {
  it("send a private list's events, its items' included, to its owner alone", async () => {
    const family = await shoppingFamily();
    const owner = await family.makeSignedInMember({ role: "child" });
    const toOwner = { audience: { kind: "members", memberIds: [owner.member.id] } };
    const toModule = { audience: { kind: "module" } };
    const list = await created<ShoppingList>(
      call(family, owner, calls.createList("Gifts", { private: true })),
    );
    await created(call(family, owner, calls.renameList(list.id, "Presents")), 200);
    const book = await created<ShoppingItem>(call(family, owner, calls.addItem(list.id, "book")));
    const [pen] = (
      await created<{ items: ShoppingItem[] }>(
        call(family, owner, calls.addItems(list.id, ["pen"])),
        200,
      )
    ).items;
    if (pen === undefined) throw new Error("No item");
    await created(call(family, owner, calls.editItem(book.id, { quantity: 2 })), 200);
    await created(call(family, owner, calls.tick(book.id)), 200);
    await created(call(family, owner, calls.untick(book.id)), 200);
    await created(call(family, owner, calls.tick(pen.id)), 200);
    await created(call(family, owner, calls.clearBought(list.id)), 200);
    expect((await call(family, owner, calls.deleteItem(book.id))).statusCode).toBe(204);
    await created(call(family, owner, calls.archive(list.id)), 200);
    await created(call(family, owner, calls.restore(list.id)), 200);
    await created(call(family, owner, calls.pin(list.id)), 200);
    const listId = list.id;

    expect(family.published).toEqual([
      { event: { type: listCreatedEvent.type, listId }, options: toOwner },
      { event: { type: listRenamedEvent.type, listId }, options: toOwner },
      { event: { type: itemAddedEvent.type, listId, itemId: book.id }, options: toOwner },
      { event: { type: itemAddedEvent.type, listId, itemId: pen.id }, options: toOwner },
      { event: { type: itemChangedEvent.type, listId, itemId: book.id }, options: toOwner },
      { event: { type: itemTickedEvent.type, listId, itemId: book.id }, options: toOwner },
      { event: { type: itemUntickedEvent.type, listId, itemId: book.id }, options: toOwner },
      { event: { type: itemTickedEvent.type, listId, itemId: pen.id }, options: toOwner },
      { event: { type: boughtItemsClearedEvent.type, listId }, options: toOwner },
      { event: { type: itemDeletedEvent.type, listId, itemId: book.id }, options: toOwner },
      { event: { type: listArchivedEvent.type, listId }, options: toOwner },
      { event: { type: listRestoredEvent.type, listId }, options: toOwner },
    ]);
    family.published.splice(0);

    // Shared, it shows to everyone with view, and its events reach them from then on.
    await created(call(family, owner, calls.share(listId)), 200);
    await created(call(family, owner, calls.share(listId)), 200);
    await created(call(family, owner, calls.renameList(listId, "Party")), 200);
    expect((await call(family, owner, calls.deleteList(listId))).statusCode).toBe(204);
    expect(family.published).toEqual([
      { event: { type: listShownEvent.type, listId }, options: toModule },
      { event: { type: listRenamedEvent.type, listId }, options: toModule },
      { event: { type: listDeletedEvent.type, listId }, options: toModule },
    ]);
  });

  it("send a private list's deletion to its owner alone, and nothing for a repeat archive", async () => {
    const family = await shoppingFamily();
    const owner = await family.makeSignedInMember({ role: "parent" });
    const toOwner = { audience: { kind: "members", memberIds: [owner.member.id] } };
    const list = await created<ShoppingList>(
      call(family, owner, calls.createList("Gifts", { private: true })),
    );
    await created(call(family, owner, calls.archive(list.id)), 200);
    family.published.splice(0);
    await created(call(family, owner, calls.archive(list.id)), 200);
    expect((await call(family, owner, calls.deleteList(list.id))).statusCode).toBe(204);
    expect(family.published).toEqual([
      { event: { type: listDeletedEvent.type, listId: list.id }, options: toOwner },
    ]);
  });
});

describe("a removed member's private lists", () => {
  it("are deleted with their items and pins, and their shared lists stay", async () => {
    const family = await shoppingFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    const gifts = await created<ShoppingList>(
      call(family, child, calls.createList("Gifts", { private: true })),
    );
    await created(call(family, child, calls.addItem(gifts.id, "book")));
    await created(call(family, child, calls.pin(gifts.id)), 200);
    const shared = await created<ShoppingList>(call(family, child, calls.createList("Family")));
    await created(call(family, child, calls.addItem(shared.id, "milk")));
    await created(call(family, child, calls.pin(shared.id)), 200);
    await created(call(family, admin, calls.pin(shared.id)), 200);
    family.published.splice(0);

    const removed = await call(family, admin, {
      method: "DELETE",
      url: `/api/v1/members/${child.member.id}`,
    });
    expect(removed.statusCode, removed.body).toBe(204);

    const { sqlite } = family.database;
    const countWhere = (sql: string, ...values: string[]): unknown =>
      sqlite.prepare<string[], { n: number }>(`SELECT count(*) AS n FROM ${sql}`).get(...values)?.n;
    expect(countWhere("shopping_lists WHERE id = ?", gifts.id)).toBe(0);
    expect(countWhere("shopping_items WHERE list_id = ?", gifts.id)).toBe(0);
    expect(countWhere("shopping_list_pins WHERE member_id = ?", child.member.id)).toBe(0);
    const after = await created<ShoppingListDetails>(
      call(family, admin, calls.getList(shared.id)),
      200,
    );
    expect(after.list).toEqual({ ...shared, openItemCount: 1, pinned: true });
    expect(after.items.map((item) => item.addedBy)).toEqual([child.member.id]);
    expect(family.published.filter((each) => each.event.type.startsWith("shopping-list."))).toEqual(
      [],
    );
  });
});

/** A tick, an untick and an edit of the item, each with its own change id, as an outbox sends them. */
function offlineChangesTo(itemId: string): Call[] {
  return [
    calls.tick(itemId, randomUUID()),
    calls.untick(itemId, randomUUID()),
    calls.editItem(itemId, { quantity: 2 }, randomUUID()),
  ];
}

describe("offline changes sent again", () => {
  const toModule = { audience: { kind: "module" } };

  it("applies a tick, an untick or an edit once per change id, telling open screens once", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const milk = await created<ShoppingItem>(call(family, parent, calls.addItem(list.id, "milk")));
    family.published.length = 0;
    const [tickId, untickId, editId, secondTickId] = [
      randomUUID(),
      randomUUID(),
      randomUUID(),
      randomUUID(),
    ];

    const ticked = await created<ShoppingItem>(
      call(family, parent, calls.tick(milk.id, tickId)),
      200,
    );
    const unticked = await created<ShoppingItem>(
      call(family, parent, calls.untick(milk.id, untickId)),
      200,
    );
    expect(unticked).toEqual(milk);
    // The tick again answers the item as it is now, unticked, and ticks nothing.
    family.clock.advance({ minutes: 1 });
    expect(await created(call(family, parent, calls.tick(milk.id, tickId)), 200)).toEqual(milk);

    const second = await created<ShoppingItem>(
      call(family, parent, calls.tick(milk.id, secondTickId)),
      200,
    );
    expect(second.boughtAt).not.toBe(ticked.boughtAt);
    expect(await created(call(family, parent, calls.untick(milk.id, untickId)), 200)).toEqual(
      second,
    );

    const edited = await created<ShoppingItem>(
      call(family, parent, calls.editItem(milk.id, { quantity: 2 }, editId)),
      200,
    );
    expect(edited).toEqual({ ...second, quantity: 2 });
    await created(
      call(family, parent, calls.editItem(milk.id, { quantity: 3 }, randomUUID())),
      200,
    );
    expect(
      await created(call(family, parent, calls.editItem(milk.id, { quantity: 2 }, editId)), 200),
    ).toEqual({ ...second, quantity: 3 });

    const event = (type: string) => ({
      event: { type, listId: list.id, itemId: milk.id },
      options: toModule,
    });
    expect(family.published).toEqual([
      event(itemTickedEvent.type),
      event(itemUntickedEvent.type),
      event(itemTickedEvent.type),
      event(itemChangedEvent.type),
      event(itemChangedEvent.type),
    ]);
  });

  it("keeps change ids per member, and remembers one that changed nothing", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const milk = await created<ShoppingItem>(call(family, parent, calls.addItem(list.id, "milk")));
    const changeId = randomUUID();

    // An untick of an unticked item changed nothing, yet it was applied.
    await created(call(family, parent, calls.untick(milk.id, changeId)), 200);
    await created(call(family, parent, calls.tick(milk.id)), 200);
    const ticked = await created<ShoppingItem>(
      call(family, parent, calls.untick(milk.id, changeId)),
      200,
    );
    expect(ticked.boughtBy).toBe(parent.member.id);
    // The same id from another member is their own change.
    expect(await created(call(family, child, calls.untick(milk.id, changeId)), 200)).toEqual(milk);
  });

  it("keeps the first buyer on a tick on a ticked item, and lets an untick win over another's tick", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const milk = await created<ShoppingItem>(call(family, parent, calls.addItem(list.id, "milk")));

    const first = await created<ShoppingItem>(call(family, parent, calls.tick(milk.id)), 200);
    family.clock.advance({ minutes: 5 });
    expect(await created(call(family, child, calls.tick(milk.id, randomUUID())), 200)).toEqual(
      first,
    );

    // The child's untick, queued before the parent's tick, is received last and wins.
    expect(await created(call(family, child, calls.untick(milk.id, randomUUID())), 200)).toEqual(
      milk,
    );
  });

  it("merges field edits field by field, the edit received last winning", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const milk = await created<ShoppingItem>(call(family, parent, calls.addItem(list.id, "milk")));

    await created(
      call(family, parent, calls.editItem(milk.id, { quantity: 2, note: "1.5%" })),
      200,
    );
    await created(
      call(family, child, calls.editItem(milk.id, { quantity: 3, unit: "l" }, randomUUID())),
      200,
    );
    const merged = await created<ShoppingItem>(
      call(family, parent, calls.editItem(milk.id, { category: "dairy" }, randomUUID())),
      200,
    );
    expect(merged).toEqual({ ...milk, quantity: 3, unit: "l", note: "1.5%", category: "dairy" });
  });

  it("adds an item with a device-made id once, answering it as it is now when sent again", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    family.published.length = 0;
    const id = randomUUID();

    const milk = await created<ShoppingItem>(
      call(family, parent, calls.addItem(list.id, "milk", { id, quantity: 2 })),
    );
    expect(milk).toMatchObject({ id, name: "milk", quantity: 2 });
    await created(call(family, parent, calls.tick(milk.id)), 200);
    const again = await created<ShoppingItem>(
      call(family, parent, calls.addItem(list.id, "milk", { id, quantity: 2 })),
    );
    expect(again).toEqual({
      ...milk,
      boughtBy: parent.member.id,
      boughtAt: family.clock.now().toISOString(),
    });
    // The same name without an id is a second item: items are never merged by name.
    const other = await created<ShoppingItem>(call(family, parent, calls.addItem(list.id, "milk")));
    expect(other.id).not.toBe(id);

    const details = await created<ShoppingListDetails>(
      call(family, parent, calls.getList(list.id)),
      200,
    );
    expect(details.items.map((item) => item.id).toSorted()).toEqual([id, other.id].toSorted());
    expect(family.published.map(({ event }) => event)).toEqual([
      { type: itemAddedEvent.type, listId: list.id, itemId: id },
      { type: itemTickedEvent.type, listId: list.id, itemId: id },
      { type: itemAddedEvent.type, listId: list.id, itemId: other.id },
    ]);
  });

  it("quick adds names with device-made ids once each, keeping the repeats dropped", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const [milkId, breadId, eggsId] = [randomUUID(), randomUUID(), randomUUID()];
    family.published.length = 0;

    const first = await created<{ items: ShoppingItem[] }>(
      call(
        family,
        parent,
        calls.addItems(list.id, [
          { id: milkId, name: "milk" },
          { id: breadId, name: "bread" },
          { id: randomUUID(), name: "Milk " },
        ]),
      ),
      200,
    );
    expect(first.items.map((item) => [item.id, item.name])).toEqual([
      [milkId, "milk"],
      [breadId, "bread"],
    ]);

    const second = await created<{ items: ShoppingItem[] }>(
      call(
        family,
        parent,
        calls.addItems(list.id, [
          { id: milkId, name: "milk" },
          { id: eggsId, name: "eggs" },
          "jam",
        ]),
      ),
      200,
    );
    expect(second.items[0]).toEqual(first.items[0]);
    expect(second.items.map((item) => item.name)).toEqual(["milk", "eggs", "jam"]);
    const jamId = second.items[2]?.id;

    const details = await created<ShoppingListDetails>(
      call(family, parent, calls.getList(list.id)),
      200,
    );
    expect(details.items).toHaveLength(4);
    expect(family.published.map(({ event }) => event)).toEqual(
      [milkId, breadId, eggsId, jamId].map((itemId) => ({
        type: itemAddedEvent.type,
        listId: list.id,
        itemId,
      })),
    );
  });

  it("answers an add sent again after its item was deleted not-found, making it no again", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const id = randomUUID();
    const batchId = randomUUID();
    await created(call(family, parent, calls.addItem(list.id, "milk", { id })));
    await created(
      call(family, parent, calls.addItems(list.id, [{ id: batchId, name: "jam" }])),
      200,
    );
    await call(family, parent, calls.deleteItem(id));
    await call(family, parent, calls.deleteItem(batchId));
    family.published.length = 0;

    expectProblem(
      await call(family, parent, calls.addItem(list.id, "milk", { id })),
      404,
      problemTypes.notFound,
    );
    expectProblem(
      await call(family, parent, calls.addItems(list.id, [{ id: batchId, name: "jam" }])),
      404,
      problemTypes.notFound,
    );
    const details = await created<ShoppingListDetails>(
      call(family, parent, calls.getList(list.id)),
      200,
    );
    expect(details.items).toEqual([]);
    expect(family.published).toEqual([]);
  });

  it("drops a change to an item deleted or cleared, on an archived or another's private list, or without edit, and lets it be sent again", async () => {
    const family = await shoppingFamily({ parent: "edit", child: "view" });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const other = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const add = async (name: string) =>
      created<ShoppingItem>(call(family, parent, calls.addItem(list.id, name)));
    const deleted = await add("milk");
    const cleared = await add("bread");
    const archivedItem = await add("jam");
    await call(family, parent, calls.deleteItem(deleted.id));
    await created(call(family, parent, calls.tick(cleared.id)), 200);
    await created(call(family, parent, calls.clearBought(list.id)), 200);
    const gifts = await created<ShoppingList>(
      call(family, other, calls.createList("Gifts", { private: true })),
    );
    const book = await created<ShoppingItem>(call(family, other, calls.addItem(gifts.id, "book")));
    family.published.length = 0;

    for (const dropped of [...offlineChangesTo(deleted.id), ...offlineChangesTo(cleared.id)]) {
      expectProblem(await call(family, parent, dropped), 404, problemTypes.notFound);
    }
    for (const dropped of offlineChangesTo(book.id)) {
      expectProblem(await call(family, parent, dropped), 404, problemTypes.notFound);
    }
    for (const dropped of offlineChangesTo(archivedItem.id)) {
      expectProblem(await call(family, child, dropped), 403, problemTypes.modulePermissionTooLow);
    }
    await created(call(family, parent, calls.archive(list.id)), 200);
    family.published.length = 0;
    const archivedChanges = offlineChangesTo(archivedItem.id);
    for (const dropped of archivedChanges) {
      expectProblem(await call(family, parent, dropped), 409, problemTypes.listArchived);
    }
    expect(family.published).toEqual([]);

    // A dropped change isn't remembered: once the list is restored, sent again, it applies.
    await created(call(family, parent, calls.restore(list.id)), 200);
    const [tick, untick, edit] = archivedChanges;
    if (tick === undefined || untick === undefined || edit === undefined) throw new Error();
    expect(await created(call(family, parent, tick), 200)).toMatchObject({
      boughtBy: parent.member.id,
    });
    expect(await created(call(family, parent, untick), 200)).toMatchObject({ boughtBy: null });
    expect(await created(call(family, parent, edit), 200)).toMatchObject({ quantity: 2 });
  });
});
