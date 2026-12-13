import { randomUUID } from "node:crypto";
import {
  itemAddedEvent,
  itemTickedEvent,
  itemUntickedEvent,
  listCreatedEvent,
  listRenamedEvent,
  problemMediaType,
  problemTypes,
  SHOPPING_LIST_MODULE_KEY,
  type ProblemType,
  type ShoppingItem,
  type ShoppingList,
  type ShoppingListDetails,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../../modules.ts";
import type {
  LiveEventFields,
  PublishOptions,
} from "../../../../platform/live-updates/live-events.ts";
import type { ModuleFactory, RoleDefaults } from "../../../../platform/modules/index.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";
import { shoppingListModule } from "../../index.ts";

interface Published {
  readonly event: LiveEventFields;
  readonly options: PublishOptions;
}

interface ShoppingFamily extends Family {
  /** Every event the module published, in order, as it gave them to the platform's port. */
  readonly published: Published[];
}

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

/**
 * A family whose shopping list records what it publishes: the module is built with the platform's
 * port wrapped in a spy that keeps each event and passes it on. Other role defaults stand for a
 * family whose admins changed them.
 */
async function shoppingFamily(roleDefaults?: RoleDefaults): Promise<ShoppingFamily> {
  const published: Published[] = [];
  const recording: ModuleFactory = (platform) => {
    const definition = shoppingListModule({
      ...platform,
      liveEvents: {
        publish(event, options) {
          published.push({ event, options });
          platform.liveEvents.publish(event, options);
        },
      },
    });
    return roleDefaults === undefined ? definition : { ...definition, roleDefaults };
  };
  const others = instanceModules.filter((module) => module !== shoppingListModule);
  const family = await makeFamily({ modules: [...others, recording] });
  families.push(family);
  return { ...family, published };
}

function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

interface Call {
  readonly method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  readonly url: string;
  readonly payload?: object;
}

const calls = {
  listLists: (): Call => ({ method: "GET", url: "/api/v1/shopping-list/lists" }),
  createList: (name: string): Call => ({
    method: "POST",
    url: "/api/v1/shopping-list/lists",
    payload: { name },
  }),
  getList: (listId: string): Call => ({
    method: "GET",
    url: `/api/v1/shopping-list/lists/${listId}`,
  }),
  renameList: (listId: string, name: string): Call => ({
    method: "PATCH",
    url: `/api/v1/shopping-list/lists/${listId}`,
    payload: { name },
  }),
  addItem: (listId: string, name: string): Call => ({
    method: "POST",
    url: `/api/v1/shopping-list/lists/${listId}/items`,
    payload: { name },
  }),
  tick: (itemId: string): Call => ({
    method: "PUT",
    url: `/api/v1/shopping-list/items/${itemId}/bought`,
  }),
  untick: (itemId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/shopping-list/items/${itemId}/bought`,
  }),
};

/** The seven routes, each on the given list and item. */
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
  ];
}

async function call(
  family: Family,
  member: SignedInTestMember,
  request: Call,
): Promise<InjectResponse> {
  return family.app.inject({
    method: request.method,
    url: request.url,
    headers: { ...apiHeaders, cookie: member.cookie },
    ...(request.payload === undefined ? {} : { payload: request.payload }),
  });
}

async function created<Body>(response: Promise<InjectResponse>, status = 201): Promise<Body> {
  const answered = await response;
  expect(answered.statusCode, answered.body).toBe(status);
  return answered.json<Body>();
}

async function switchModule(family: Family, admin: SignedInTestMember, on: boolean): Promise<void> {
  const response = await family.app.inject({
    method: "PUT",
    url: `/api/v1/modules/${SHOPPING_LIST_MODULE_KEY}/switch`,
    headers: { ...apiHeaders, cookie: admin.cookie },
    payload: { on },
  });
  expect(response.statusCode, response.body).toBe(200);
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
    expect(listed.lists.map((list) => [list.id, list.openItemCount])).toEqual([
      [weekly.id, 1],
      [second.id, 0],
    ]);

    const renamed = await created<ShoppingList>(
      call(family, child, calls.renameList(weekly.id, " Party ")),
      200,
    );
    expect(renamed).toEqual({ ...weekly, name: "Party", openItemCount: 1 });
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

  it("refuses none on all seven routes", async () => {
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
  it("answers all seven routes module-switched-off, and keeps the data for when it is on", async () => {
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
      if (route.name === "listShoppingLists" || route.name === "createShoppingList") continue;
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
