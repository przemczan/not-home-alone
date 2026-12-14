import { randomUUID } from "node:crypto";
import {
  itemAddedEvent,
  itemTickedEvent,
  problemTypes,
  type ShoppingFavourite,
  type ShoppingItem,
  type ShoppingList,
  type ShoppingSuggestion,
} from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import type { Family, SignedInTestMember } from "../../../../../test/support/members.ts";
import {
  call,
  calls,
  closeShoppingFamilies,
  created,
  expectProblem,
  shoppingFamily,
} from "./shopping-list-routes.fixtures.ts";

afterEach(closeShoppingFamilies);

async function suggestions(
  family: Family,
  member: SignedInTestMember,
): Promise<ShoppingSuggestion[]> {
  return (
    await created<{ suggestions: ShoppingSuggestion[] }>(
      call(family, member, calls.suggestions()),
      200,
    )
  ).suggestions;
}

/** Adds an item of the name to the list and ticks it, as the member. */
async function buy(
  family: Family,
  member: SignedInTestMember,
  listId: string,
  name: string,
  fields: object = {},
): Promise<ShoppingItem> {
  const item = await created<ShoppingItem>(
    call(family, member, calls.addItem(listId, name, fields)),
  );
  return created<ShoppingItem>(call(family, member, calls.tick(item.id)), 200);
}

describe("the history", () => {
  it("counts a tick on a shared list once, whatever the repeats, unticks and re-ticks", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const milk = await buy(family, parent, list.id, "Milk", {
      quantity: 2,
      unit: "l",
      category: "dairy",
    });
    const firstBoughtAt = family.clock.now().toISOString();

    expect(await suggestions(family, parent)).toEqual([
      {
        historyId: expect.any(String),
        favouriteId: null,
        name: "Milk",
        category: "dairy",
        unit: "l",
        lastQuantity: 2,
        timesBought: 1,
        lastBoughtAt: firstBoughtAt,
        favourite: false,
      },
    ]);

    family.clock.advance({ minutes: 5 });
    await created(call(family, parent, calls.tick(milk.id)), 200);
    expect((await suggestions(family, parent))[0]).toMatchObject({
      timesBought: 1,
      lastBoughtAt: firstBoughtAt,
    });

    await created(call(family, parent, calls.untick(milk.id)), 200);
    expect((await suggestions(family, parent))[0]?.timesBought).toBe(1);
    family.clock.advance({ minutes: 5 });
    await created(call(family, parent, calls.tick(milk.id)), 200);
    expect((await suggestions(family, parent))[0]).toMatchObject({
      timesBought: 1,
      lastBoughtAt: family.clock.now().toISOString(),
    });
  });

  it("grows not from a tick sent again with its change id", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const milk = await created<ShoppingItem>(call(family, parent, calls.addItem(list.id, "Milk")));
    const changeId = randomUUID();
    await created(call(family, parent, calls.tick(milk.id, changeId)), 200);
    const before = await suggestions(family, parent);

    await created(call(family, parent, calls.untick(milk.id)), 200);
    family.clock.advance({ minutes: 5 });
    await created(call(family, parent, calls.tick(milk.id, changeId)), 200);
    expect(await suggestions(family, parent)).toEqual(before);
    expect(before[0]).toMatchObject({ timesBought: 1 });
  });

  it("keeps one entry for names matching trimmed and whatever the case, Polish letters too", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    await buy(family, parent, list.id, "Milk");
    family.clock.advance({ minutes: 1 });
    await buy(family, parent, list.id, "milk ");
    family.clock.advance({ minutes: 1 });
    await buy(family, parent, list.id, "Ćma");
    family.clock.advance({ minutes: 1 });
    await buy(family, parent, list.id, " ćma");
    family.clock.advance({ minutes: 1 });
    await buy(family, parent, list.id, "ĆMA");

    expect(
      (await suggestions(family, parent)).map(({ name, timesBought }) => [name, timesBought]),
    ).toEqual([
      ["ĆMA", 3],
      ["milk", 2],
    ]);
  });

  it("never grows from a private list, whose owner still gets the family's suggestions", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const shared = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const mine = await created<ShoppingList>(
      call(family, child, calls.createList("Mine", { private: true })),
    );
    await buy(family, parent, shared.id, "Bread");
    const gift = await buy(family, child, mine.id, "Gift");
    await created(call(family, child, calls.star("Tea")), 200);

    expect((await suggestions(family, child)).map((each) => each.name)).toEqual(["Bread", "Tea"]);
    expect((await suggestions(family, parent)).map((each) => each.name)).toEqual(["Bread", "Tea"]);

    // Shared later, the item ticked while private still never counted.
    await created(call(family, child, calls.share(mine.id)), 200);
    await created(call(family, child, calls.tick(gift.id)), 200);
    expect((await suggestions(family, parent)).map((each) => each.name)).toEqual(["Bread", "Tea"]);
  });

  it("drops an entry not bought for 12 months on the next read or tick, keeping one of 11", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    const { sqlite } = family.database;
    // The clock stands at 2026-03-01T09:00Z; a session wouldn't outlive moving it a year on.
    const insert = sqlite.prepare(
      "INSERT INTO shopping_history (id, family_id, name_key, name, category, last_quantity_thousandths, times_bought, last_bought_at, updated_at) VALUES (?, ?, ?, ?, 'other', 1000, 1, ?, ?)",
    );
    const { familyId } = sqlite
      .prepare<[string], { familyId: string }>(
        "SELECT family_id AS familyId FROM shopping_lists WHERE id = ?",
      )
      .get(list.id) ?? { familyId: "" };
    const entryBoughtAt = (name: string, at: string): void => {
      const time = new Date(at).getTime();
      insert.run(randomUUID(), familyId, name.toLowerCase(), name, time, time);
    };
    const names = (): unknown[] =>
      sqlite.prepare("SELECT name FROM shopping_history ORDER BY name").all();
    entryBoughtAt("Sparklers", "2025-02-28T09:00:00.000Z");
    entryBoughtAt("Pumpkin", "2025-04-01T09:00:00.000Z");

    expect((await suggestions(family, parent)).map((each) => each.name)).toEqual(["Pumpkin"]);
    expect(names()).toEqual([{ name: "Pumpkin" }]);

    entryBoughtAt("Wreath", "2025-02-28T08:59:59.999Z");
    await buy(family, parent, list.id, "Bread");
    expect(names()).toEqual([{ name: "Bread" }, { name: "Pumpkin" }]);
  });

  it("lets a member with edit remove an entry, leaving a favourite of its name", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    await buy(family, parent, list.id, "Milk");
    const favourite = await created<ShoppingFavourite>(
      call(family, child, calls.star(" milk ")),
      200,
    );
    const [entry] = await suggestions(family, parent);
    expect(entry).toMatchObject({ favouriteId: favourite.id, favourite: true, timesBought: 1 });

    const removed = await call(family, child, calls.removeHistoryEntry(entry?.historyId ?? ""));
    expect(removed.statusCode, removed.body).toBe(204);
    expect(await suggestions(family, parent)).toEqual([
      {
        historyId: null,
        favouriteId: favourite.id,
        name: "milk",
        category: "other",
        unit: null,
        lastQuantity: null,
        timesBought: 0,
        lastBoughtAt: null,
        favourite: true,
      },
    ]);
    expectProblem(
      await call(family, child, calls.removeHistoryEntry(entry?.historyId ?? "")),
      404,
      problemTypes.notFound,
    );
  });
});

describe("favourites", () => {
  it("star a name once, trimmed and whatever the case, and unstar it", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const starred = await created<ShoppingFavourite>(
      call(family, parent, calls.star(" Żółty ser ")),
      200,
    );
    expect(starred).toEqual({
      id: expect.any(String),
      name: "Żółty ser",
      starredAt: family.clock.now().toISOString(),
    });
    family.clock.advance({ minutes: 1 });
    expect(await created(call(family, child, calls.star("ŻÓŁTY SER")), 200)).toEqual(starred);

    const unstarred = await call(family, child, calls.unstar(starred.id));
    expect(unstarred.statusCode, unstarred.body).toBe(204);
    expect(await suggestions(family, parent)).toEqual([]);
    expectProblem(await call(family, child, calls.unstar(starred.id)), 404, problemTypes.notFound);
  });

  it("refuse a name blank once trimmed or too long", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    expectProblem(await call(family, parent, calls.star("  ")), 400, problemTypes.validationFailed);
    expectProblem(
      await call(family, parent, calls.star("x".repeat(121))),
      400,
      problemTypes.validationFailed,
    );
  });
});

describe("history and favourite permissions", () => {
  it("let view read the suggestions and refuse it starring, unstarring and removing", async () => {
    const family = await shoppingFamily({ parent: "edit", child: "view" });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    await buy(family, parent, list.id, "Milk");
    const favourite = await created<ShoppingFavourite>(
      call(family, parent, calls.star("Tea")),
      200,
    );
    const read = await suggestions(family, child);
    expect(read.map((each) => each.name)).toEqual(["Milk", "Tea"]);

    for (const request of [
      calls.star("Coffee"),
      calls.unstar(favourite.id),
      calls.removeHistoryEntry(read[0]?.historyId ?? ""),
    ]) {
      expectProblem(await call(family, child, request), 403, problemTypes.modulePermissionTooLow);
    }
    expect((await suggestions(family, parent)).map((each) => each.name)).toEqual(["Milk", "Tea"]);
  });

  it("answer another family's entry and favourite not-found, and never show them", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const { sqlite } = family.database;
    const otherFamily = randomUUID();
    const otherEntry = randomUUID();
    const otherFavourite = randomUUID();
    const at = family.clock.now().getTime();
    sqlite.prepare("INSERT INTO families (id, created_at) VALUES (?, ?)").run(otherFamily, at);
    sqlite
      .prepare(
        "INSERT INTO shopping_history (id, family_id, name_key, name, category, last_quantity_thousandths, times_bought, last_bought_at, updated_at) VALUES (?, ?, 'caviar', 'Caviar', 'other', 1000, 3, ?, ?)",
      )
      .run(otherEntry, otherFamily, at, at);
    sqlite
      .prepare(
        "INSERT INTO shopping_favourites (id, family_id, name_key, name, starred_at) VALUES (?, ?, 'truffles', 'Truffles', ?)",
      )
      .run(otherFavourite, otherFamily, at);

    expect(await suggestions(family, parent)).toEqual([]);
    expectProblem(
      await call(family, parent, calls.removeHistoryEntry(otherEntry)),
      404,
      problemTypes.notFound,
    );
    expectProblem(
      await call(family, parent, calls.unstar(otherFavourite)),
      404,
      problemTypes.notFound,
    );
    expect(sqlite.prepare("SELECT count(*) AS n FROM shopping_history").get()).toEqual({ n: 1 });
    expect(sqlite.prepare("SELECT count(*) AS n FROM shopping_favourites").get()).toEqual({ n: 1 });
  });
});

describe("history and favourite live events", () => {
  it("publish none, while a tick tells of the item as before", async () => {
    const family = await shoppingFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const list = await created<ShoppingList>(call(family, parent, calls.createList("Shop")));
    family.published.splice(0);
    const milk = await buy(family, parent, list.id, "Milk");
    const favourite = await created<ShoppingFavourite>(
      call(family, parent, calls.star("Tea")),
      200,
    );
    const [entry] = await suggestions(family, parent);
    await call(family, parent, calls.removeHistoryEntry(entry?.historyId ?? ""));
    await call(family, parent, calls.unstar(favourite.id));

    const toModule = { audience: { kind: "module" } };
    expect(family.published).toEqual([
      { event: { type: itemAddedEvent.type, listId: list.id, itemId: milk.id }, options: toModule },
      {
        event: { type: itemTickedEvent.type, listId: list.id, itemId: milk.id },
        options: toModule,
      },
    ]);
  });
});
