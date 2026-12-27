import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import type { Database } from "../../../../platform/database/open.ts";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import {
  migratedDatabase,
  silentLogger,
  temporaryFileStorage,
} from "../../../../test-support/test-app.ts";
import { unusedDiskSpace } from "../../../../test-support/unused-disk-space.ts";
import { noMadeThrough, nothingMadeThrough } from "../../../../test-support/no-made-through.ts";
import { unusedOutgoingFetch, unusedSeals } from "../../../../test-support/unused-outgoing.ts";
import { unusedEmail } from "../../../../test-support/unused-email.ts";
import { unusedAppPush } from "../../../../test-support/unused-app-push.ts";
import { unusedAppSessions } from "../../../../test-support/unused-app-sessions.ts";
import { unusedFamilyPosts } from "../../../../test-support/unused-family-posts.ts";
import { unusedLinks } from "../../../../test-support/unused-links.ts";
import { unusedMapsFolder } from "../../../../test-support/unused-maps-folder.ts";
import { unusedMedia } from "../../../../test-support/unused-media.ts";
import { newItem, type ShoppingItem, tick, untick } from "../../domain/shopping-item.ts";
import { shoppingListModule } from "../../index.ts";
import {
  deleteMemberShoppingData,
  SqliteShoppingListRepository,
} from "./sqlite-shopping-list-repository.ts";
import { Transactions } from "../../../../platform/database/transactions.ts";
import { unusedWebhookPorts } from "../../../../test-support/unused-webhook-ports.ts";
import { UploadClaims } from "../../../../platform/storage/uploads/module-uploads.ts";

const databases: Database[] = [];

afterEach(() => {
  for (const opened of databases.splice(0)) opened.sqlite.close();
});

function openDatabase(): Database {
  const opened = migratedDatabase();
  databases.push(opened);
  return opened;
}

interface FamilyRows {
  readonly familyId: string;
  readonly memberId: string;
  readonly listId: string;
}

/** A family with a member, a list and one bought and one open item, inserted directly. */
function familyWithRows({ sqlite }: Database, username: string): FamilyRows {
  const at = Date.now();
  const rows = { familyId: randomUUID(), memberId: randomUUID(), listId: randomUUID() };
  sqlite.prepare("INSERT INTO families (id, created_at) VALUES (?, ?)").run(rows.familyId, at);
  sqlite
    .prepare(
      "INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour) VALUES (?, ?, ?, 'Someone', 'parent', 0, ?, 'red')",
    )
    .run(rows.memberId, rows.familyId, username, at);
  sqlite
    .prepare(
      "INSERT INTO shopping_lists (id, family_id, name, owner_id, created_at, updated_at) VALUES (?, ?, 'Shop', ?, ?, ?)",
    )
    .run(rows.listId, rows.familyId, rows.memberId, at, at);
  const item = sqlite.prepare(
    "INSERT INTO shopping_items (id, family_id, list_id, name, added_by, added_at, bought_by, bought_at, updated_at) VALUES (?, ?, ?, 'milk', ?, ?, ?, ?, ?)",
  );
  item.run(randomUUID(), rows.familyId, rows.listId, rows.memberId, at, null, null, at);
  item.run(randomUUID(), rows.familyId, rows.listId, rows.memberId, at, rows.memberId, at, at);
  return rows;
}

function countsOf(
  { sqlite }: Database,
  familyId: string,
): { lists: number; items: number; orders: number } {
  const count = (table: string): number =>
    sqlite
      .prepare<[string], { n: number }>(`SELECT count(*) AS n FROM ${table} WHERE family_id = ?`)
      .get(familyId)?.n ?? 0;
  return {
    lists: count("shopping_lists"),
    items: count("shopping_items"),
    orders: count("shopping_category_order"),
  };
}

/** A second list of the family, for clearing scoped to one list. */
function anotherList({ sqlite }: Database, rows: FamilyRows): string {
  const listId = randomUUID();
  sqlite
    .prepare(
      "INSERT INTO shopping_lists (id, family_id, name, owner_id, created_at, updated_at) VALUES (?, ?, 'Other', ?, 1, 1)",
    )
    .run(listId, rows.familyId, rows.memberId);
  return listId;
}

/** Another member of the family, a Child, inserted directly. */
function anotherMember({ sqlite }: Database, rows: FamilyRows, username: string): string {
  const memberId = randomUUID();
  sqlite
    .prepare(
      "INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour) VALUES (?, ?, ?, 'Someone', 'child', 0, 1, 'blue')",
    )
    .run(memberId, rows.familyId, username);
  return memberId;
}

/** A list of the family owned by `ownerId`, private unless said, with one open item they added. */
function listOwnedBy(
  { sqlite }: Database,
  rows: FamilyRows,
  ownerId: string,
  visibility: "shared" | "private" = "private",
): string {
  const listId = randomUUID();
  sqlite
    .prepare(
      "INSERT INTO shopping_lists (id, family_id, name, owner_id, visibility, created_at, updated_at) VALUES (?, ?, 'Mine', ?, ?, 2, 2)",
    )
    .run(listId, rows.familyId, ownerId, visibility);
  sqlite
    .prepare(
      "INSERT INTO shopping_items (id, family_id, list_id, name, added_by, added_at, updated_at) VALUES (?, ?, ?, 'gift', ?, 2, 2)",
    )
    .run(randomUUID(), rows.familyId, listId, ownerId);
  return listId;
}

function pinCount({ sqlite }: Database, familyId: string): number {
  return (
    sqlite
      .prepare<[string], { n: number }>(
        "SELECT count(*) AS n FROM shopping_list_pins WHERE family_id = ?",
      )
      .get(familyId)?.n ?? 0
  );
}

describe("the shopping list's migration", () => {
  it("makes both tables on an empty database, each index led by family_id", () => {
    const { sqlite } = openDatabase();
    for (const table of ["shopping_lists", "shopping_items", "shopping_list_pins"]) {
      const indexes = sqlite
        .prepare<[], { name: string; origin: string }>(`PRAGMA index_list('${table}')`)
        .all()
        .filter((index) => index.origin === "c");
      expect(indexes.length, table).toBeGreaterThan(0);
      for (const index of indexes) {
        const [first] = sqlite
          .prepare<[], { name: string }>(`PRAGMA index_info('${index.name}')`)
          .all();
        expect(first?.name, index.name).toBe("family_id");
      }
    }
  });

  it("keeps who bought an item and when both set or both null", () => {
    const opened = openDatabase();
    const rows = familyWithRows(opened, "buyer");
    const insert = opened.sqlite.prepare(
      "INSERT INTO shopping_items (id, family_id, list_id, name, added_by, added_at, bought_by, bought_at, updated_at) VALUES (?, ?, ?, 'x', ?, 1, ?, ?, 1)",
    );
    expect(() =>
      insert.run(randomUUID(), rows.familyId, rows.listId, rows.memberId, rows.memberId, null),
    ).toThrow(/CHECK constraint failed/);
    expect(() =>
      insert.run(randomUUID(), rows.familyId, rows.listId, rows.memberId, null, 1),
    ).toThrow(/CHECK constraint failed/);
  });
});

describe("a list's visibility", () => {
  it("makes a list there before it shared and not archived, and refuses any other visibility", () => {
    const opened = openDatabase();
    const rows = familyWithRows(opened, "old");
    const repository = new SqliteShoppingListRepository(opened.db, nothingMadeThrough);
    expect(repository.findList(rows.familyId, rows.listId)).toEqual(
      expect.objectContaining({ visibility: "shared", archivedAt: null }),
    );
    expect(() =>
      opened.sqlite
        .prepare(
          "INSERT INTO shopping_lists (id, family_id, name, owner_id, visibility, created_at, updated_at) VALUES (?, ?, 'x', ?, 'secret', 1, 1)",
        )
        .run(randomUUID(), rows.familyId, rows.memberId),
    ).toThrow(/CHECK constraint failed/);
  });

  it("saves the visibility and the archive time", () => {
    const opened = openDatabase();
    const rows = familyWithRows(opened, "saver");
    const repository = new SqliteShoppingListRepository(opened.db, nothingMadeThrough);
    const listId = listOwnedBy(opened, rows, rows.memberId);
    const list = repository.findList(rows.familyId, listId);
    if (list === undefined) throw new Error("No list");
    const at = new Date("2026-03-01T09:00:00.000Z");
    const changed = { ...list, visibility: "shared", archivedAt: at, updatedAt: at } as const;
    repository.updateList(changed);
    expect(repository.findList(rows.familyId, listId)).toEqual(changed);
  });
});

describe("the lists a member sees", () => {
  it("are the shared lists and their own private ones, archived ones included", () => {
    const opened = openDatabase();
    const rows = familyWithRows(opened, "owner");
    const otherId = anotherMember(opened, rows, "other");
    const repository = new SqliteShoppingListRepository(opened.db, nothingMadeThrough);
    const privateId = listOwnedBy(opened, rows, rows.memberId);
    const list = repository.findList(rows.familyId, rows.listId);
    if (list === undefined) throw new Error("No list");
    repository.updateList({ ...list, archivedAt: new Date(5) });

    const idsFor = (viewerId: string | null): Set<string> =>
      new Set(repository.listSummaries(rows.familyId, viewerId).map((each) => each.list.id));
    expect(idsFor(rows.memberId)).toEqual(new Set([rows.listId, privateId]));
    expect(idsFor(otherId)).toEqual(new Set([rows.listId]));
    // An integration session.
    expect(idsFor(null)).toEqual(new Set([rows.listId]));
    expect(repository.listSummaries(rows.familyId, rows.memberId)).toEqual([
      expect.objectContaining({ openItemCount: 1, boughtItemCount: 0, pinned: false }),
      expect.objectContaining({ openItemCount: 1, boughtItemCount: 1, pinned: false }),
    ]);
  });
});

describe("a list's item counts", () => {
  it("count open items and bought ones not yet cleared, alike in the lists and for one list", () => {
    const opened = openDatabase();
    const rows = familyWithRows(opened, "counter");
    const emptyId = anotherList(opened, rows);
    const repository = new SqliteShoppingListRepository(opened.db, nothingMadeThrough);
    const countsOfList = (listId: string): unknown => {
      const summary = repository
        .listSummaries(rows.familyId, rows.memberId)
        .find((each) => each.list.id === listId);
      expect(summary, listId).toBeDefined();
      const counts = repository.itemCounts(rows.familyId, listId);
      expect(summary).toEqual(expect.objectContaining(counts));
      return counts;
    };
    const itemBy = (bought: boolean): ShoppingItem => {
      const found = repository
        .itemsOf(rows.familyId, rows.listId)
        .find((item) => (item.bought !== null) === bought);
      if (found === undefined) throw new Error("No item");
      return found;
    };
    const at = new Date("2026-03-01T09:00:00.000Z");

    expect(countsOfList(emptyId)).toEqual({ openItemCount: 0, boughtItemCount: 0 });
    expect(countsOfList(rows.listId)).toEqual({ openItemCount: 1, boughtItemCount: 1 });

    repository.updatePurchase(tick(itemBy(false), rows.memberId, at).item);
    expect(countsOfList(rows.listId)).toEqual({ openItemCount: 0, boughtItemCount: 2 });

    repository.updatePurchase(untick(itemBy(true), at).item);
    expect(countsOfList(rows.listId)).toEqual({ openItemCount: 1, boughtItemCount: 1 });

    repository.deleteBoughtItems(rows.familyId, rows.listId);
    expect(countsOfList(rows.listId)).toEqual({ openItemCount: 1, boughtItemCount: 0 });
  });
});

describe("pins", () => {
  it("are each member's own, and pinning or unpinning twice changes nothing", () => {
    const opened = openDatabase();
    const rows = familyWithRows(opened, "pinner");
    const otherId = anotherMember(opened, rows, "other");
    const repository = new SqliteShoppingListRepository(opened.db, nothingMadeThrough);

    repository.pin(rows.familyId, rows.listId, rows.memberId, new Date(1));
    repository.pin(rows.familyId, rows.listId, rows.memberId, new Date(2));
    expect(repository.isPinned(rows.familyId, rows.listId, rows.memberId)).toBe(true);
    expect(repository.isPinned(rows.familyId, rows.listId, otherId)).toBe(false);
    expect(repository.listSummaries(rows.familyId, rows.memberId)[0]?.pinned).toBe(true);
    expect(repository.listSummaries(rows.familyId, otherId)[0]?.pinned).toBe(false);
    expect(repository.listSummaries(rows.familyId, null)[0]?.pinned).toBe(false);
    expect(pinCount(opened, rows.familyId)).toBe(1);

    repository.unpin(rows.familyId, rows.listId, rows.memberId);
    repository.unpin(rows.familyId, rows.listId, rows.memberId);
    expect(repository.isPinned(rows.familyId, rows.listId, rows.memberId)).toBe(false);
  });

  it("are never another family's", () => {
    const opened = openDatabase();
    const ours = familyWithRows(opened, "ours");
    const theirs = familyWithRows(opened, "theirs");
    const repository = new SqliteShoppingListRepository(opened.db, nothingMadeThrough);
    repository.pin(theirs.familyId, theirs.listId, theirs.memberId, new Date(1));
    expect(repository.isPinned(ours.familyId, theirs.listId, theirs.memberId)).toBe(false);
    repository.unpin(ours.familyId, theirs.listId, theirs.memberId);
    expect(pinCount(opened, theirs.familyId)).toBe(1);
  });
});

describe("deleting a list", () => {
  it("deletes it with its items and every pin on it, and never another family's", () => {
    const opened = openDatabase();
    const ours = familyWithRows(opened, "ours");
    const theirs = familyWithRows(opened, "theirs");
    const otherId = anotherMember(opened, ours, "other");
    const repository = new SqliteShoppingListRepository(opened.db, nothingMadeThrough);
    const keptId = anotherList(opened, ours);
    repository.pin(ours.familyId, ours.listId, ours.memberId, new Date(1));
    repository.pin(ours.familyId, ours.listId, otherId, new Date(1));
    repository.pin(ours.familyId, keptId, otherId, new Date(1));

    repository.deleteList(ours.familyId, theirs.listId);
    repository.deleteList(ours.familyId, ours.listId);

    expect(repository.findList(ours.familyId, ours.listId)).toBeUndefined();
    expect(countsOf(opened, ours.familyId)).toEqual({ lists: 1, items: 0, orders: 0 });
    expect(repository.isPinned(ours.familyId, keptId, otherId)).toBe(true);
    expect(pinCount(opened, ours.familyId)).toBe(1);
    expect(countsOf(opened, theirs.familyId)).toEqual({ lists: 1, items: 2, orders: 0 });
  });
});

describe("the item fields", () => {
  it("give an item there before them quantity 1, no unit, category other and no note", () => {
    const opened = openDatabase();
    const rows = familyWithRows(opened, "old");
    const repository = new SqliteShoppingListRepository(opened.db, nothingMadeThrough);
    for (const each of repository.itemsOf(rows.familyId, rows.listId)) {
      expect(each).toEqual(
        expect.objectContaining({ quantity: 1, unit: null, category: "other", note: null }),
      );
    }
    expect(
      opened.sqlite
        .prepare(
          "SELECT DISTINCT quantity_thousandths AS q FROM shopping_items WHERE family_id = ?",
        )
        .all(rows.familyId),
    ).toEqual([{ q: 1000 }]);
  });

  it("store the quantity exactly as thousandths, and save each field", () => {
    const opened = openDatabase();
    const rows = familyWithRows(opened, "fields");
    const repository = new SqliteShoppingListRepository(opened.db, nothingMadeThrough);
    const at = new Date("2026-03-01T09:00:00.000Z");
    const added = newItem({
      id: randomUUID(),
      familyId: rows.familyId,
      listId: rows.listId,
      name: "flour",
      quantity: 0.5,
      unit: "kg",
      category: "pantry",
      note: "wholemeal",
      addedBy: rows.memberId,
      at,
    });
    repository.addItem(added);
    expect(repository.findItem(rows.familyId, added.id)).toEqual(added);
    expect(
      opened.sqlite
        .prepare("SELECT quantity_thousandths AS q FROM shopping_items WHERE id = ?")
        .get(added.id),
    ).toEqual({ q: 500 });

    const changed = {
      ...added,
      name: "rye flour",
      quantity: 1.125,
      unit: null,
      category: "bakery",
      note: null,
      updatedAt: new Date(at.getTime() + 1000),
    } as const;
    repository.updateFields(changed);
    expect(repository.findItem(rows.familyId, added.id)).toEqual(changed);
  });

  it("refuse a quantity of 0 or less", () => {
    const opened = openDatabase();
    const rows = familyWithRows(opened, "zero");
    expect(() =>
      opened.sqlite
        .prepare(
          "INSERT INTO shopping_items (id, family_id, list_id, name, quantity_thousandths, added_by, added_at, updated_at) VALUES (?, ?, ?, 'x', 0, ?, 1, 1)",
        )
        .run(randomUUID(), rows.familyId, rows.listId, rows.memberId),
    ).toThrow(/CHECK constraint failed/);
  });
});

describe("deleting items", () => {
  it("deletes one item of the family, and never another family's", () => {
    const opened = openDatabase();
    const ours = familyWithRows(opened, "ours");
    const theirs = familyWithRows(opened, "theirs");
    const repository = new SqliteShoppingListRepository(opened.db, nothingMadeThrough);
    const [ourItem] = repository.itemsOf(ours.familyId, ours.listId);
    const [theirItem] = repository.itemsOf(theirs.familyId, theirs.listId);
    if (ourItem === undefined || theirItem === undefined) throw new Error("No items");

    repository.deleteItem(ours.familyId, theirItem.id);
    repository.deleteItem(ours.familyId, ourItem.id);

    expect(repository.findItem(ours.familyId, ourItem.id)).toBeUndefined();
    expect(repository.findItem(theirs.familyId, theirItem.id)).toEqual(theirItem);
    expect(countsOf(opened, ours.familyId).items).toBe(1);
  });

  it("clears the bought items of one list of one family, and says how many", () => {
    const opened = openDatabase();
    const ours = familyWithRows(opened, "ours");
    const theirs = familyWithRows(opened, "theirs");
    const repository = new SqliteShoppingListRepository(opened.db, nothingMadeThrough);
    const otherListId = anotherList(opened, ours);
    const at = new Date();
    const boughtElsewhere = {
      ...newItem({
        id: randomUUID(),
        familyId: ours.familyId,
        listId: otherListId,
        name: "jam",
        addedBy: ours.memberId,
        at,
      }),
      bought: { by: ours.memberId, at },
    };
    repository.addItem(boughtElsewhere);

    // Named, only bought items of the list go: none, nor one bought on another list.
    expect(repository.deleteBoughtItems(ours.familyId, ours.listId, [])).toBe(0);
    expect(repository.deleteBoughtItems(ours.familyId, ours.listId, [boughtElsewhere.id])).toBe(0);
    expect(repository.deleteBoughtItems(ours.familyId, ours.listId)).toBe(1);
    expect(repository.deleteBoughtItems(ours.familyId, ours.listId)).toBe(0);
    // Another family's list by its id is never cleared.
    expect(repository.deleteBoughtItems(ours.familyId, theirs.listId)).toBe(0);

    const left = repository.itemsOf(ours.familyId, ours.listId);
    expect(left.map((each) => each.bought)).toEqual([null]);
    expect(repository.findItem(ours.familyId, boughtElsewhere.id)).toEqual(boughtElsewhere);
    expect(countsOf(opened, theirs.familyId).items).toBe(2);
  });
});

describe("the record of what items were made through", () => {
  it("hears of every item written and deleted, a deleted list's too, and of no write that changed nothing", () => {
    const opened = openDatabase();
    const rows = familyWithRows(opened, "record");
    const told: [string, ...string[]][] = [];
    const repository = new SqliteShoppingListRepository(opened.db, {
      ...nothingMadeThrough,
      added: (id) => told.push(["added", id]),
      changed: (id) => told.push(["changed", id]),
      removed: (ids) => told.push(["removed", ...ids.toSorted()]),
    });
    const items = repository.itemsOf(rows.familyId, rows.listId);
    const open = items.find((item) => item.bought === null);
    const bought = items.find((item) => item.bought !== null);
    if (open === undefined || bought === undefined) throw new Error("No items");
    const [first, second] = ["first", "second"] as const;
    const at = new Date();
    const { familyId, listId, memberId: addedBy } = rows;
    const jam = newItem({ id: first, familyId, listId, name: "jam", addedBy, at });

    repository.addItem(jam);
    repository.addItem({ ...jam, id: second });
    repository.updateFields({ ...jam, name: "honey" });
    repository.updatePurchase(tick(jam, addedBy, at).item);
    repository.updatePurchase(untick(jam, at).item);
    repository.updateFields({ ...jam, id: randomUUID() });
    repository.deleteItem(familyId, open.id);
    repository.deleteItem(familyId, open.id);
    repository.deleteBoughtItems(familyId, listId);
    repository.deleteList(familyId, listId);

    expect(told).toEqual([
      ["added", first],
      ["added", second],
      ["changed", first],
      ["changed", first],
      ["changed", first],
      ["removed", open.id],
      ["removed", bought.id],
      ["removed", first, second],
    ]);
  });
});

describe("the category order", () => {
  it("is none until saved, then read as saved, per family", () => {
    const opened = openDatabase();
    const ours = familyWithRows(opened, "ours");
    const theirs = familyWithRows(opened, "theirs");
    const repository = new SqliteShoppingListRepository(opened.db, nothingMadeThrough);

    expect(repository.categoryOrder(ours.familyId)).toBeUndefined();
    repository.saveCategoryOrder(ours.familyId, ["frozen", "produce"], new Date(1));
    expect(repository.categoryOrder(ours.familyId)).toEqual(["frozen", "produce"]);
    repository.saveCategoryOrder(ours.familyId, ["other"], new Date(2));
    expect(repository.categoryOrder(ours.familyId)).toEqual(["other"]);
    expect(repository.categoryOrder(theirs.familyId)).toBeUndefined();
    expect(countsOf(opened, ours.familyId).orders).toBe(1);
  });
});

describe("deleting the module's data", () => {
  it("removes the family's lists, items, pins and category order only, with no files to remove", async () => {
    const opened = openDatabase();
    const ours = familyWithRows(opened, "ours");
    const theirs = familyWithRows(opened, "theirs");
    const repository = new SqliteShoppingListRepository(opened.db, nothingMadeThrough);
    repository.saveCategoryOrder(ours.familyId, ["dairy"], new Date());
    repository.saveCategoryOrder(theirs.familyId, ["dairy"], new Date());
    repository.pin(ours.familyId, ours.listId, ours.memberId, new Date());
    repository.pin(theirs.familyId, theirs.listId, theirs.memberId, new Date());
    const storage = await temporaryFileStorage(opened);
    onTestFinished(() => storage.close());
    const definition = shoppingListModule({
      database: opened,
      transactions: new Transactions(opened.sqlite),
      clock: new FakeClock(),
      liveEvents: { publish: () => undefined },
      files: storage.files,
      uploads: new UploadClaims(new FakeClock()),
      media: unusedMedia,
      email: unusedEmail,
      notifications: {
        notify: async () => undefined,
        withdraw: () => undefined,
        markRead: () => undefined,
      },
      reminders: { replaceForItem: () => undefined, removeForItem: () => undefined },
      connections: { thatMayKnowWhoIsHome: () => [] },
      ...unusedWebhookPorts,
      timeZones: { family: () => "UTC", ofMember: () => "UTC" },
      audit: { record: () => undefined },
      instanceOrigin: "http://localhost:3000",
      mapsFolder: unusedMapsFolder,
      diskSpace: unusedDiskSpace,
      outgoingFetch: unusedOutgoingFetch,
      seals: unusedSeals,
      madeThrough: noMadeThrough,
      release: "0.0.0-test",
      logger: silentLogger,
      modules: { isOn: () => true },
      links: unusedLinks,
      familyPosts: unusedFamilyPosts,
      appPush: unusedAppPush,
      appSessions: unusedAppSessions,
      members: {
        find: () => undefined,
        list: () => [],
        parents: () => [],
        permissionFor: () => "none",
      },
    });

    const removed = opened.db.transaction((tx) =>
      definition.deleteData({ tx, familyId: ours.familyId }),
    );

    expect(removed).toEqual({ filesToRemove: [] });
    expect(countsOf(opened, ours.familyId)).toEqual({ lists: 0, items: 0, orders: 0 });
    expect(countsOf(opened, theirs.familyId)).toEqual({ lists: 1, items: 2, orders: 1 });
    expect(pinCount(opened, ours.familyId)).toBe(0);
    expect(pinCount(opened, theirs.familyId)).toBe(1);
  });
});

describe("a removed member's data", () => {
  it("loses their private lists, items and pins on them, and their own pins", () => {
    const opened = openDatabase();
    const rows = familyWithRows(opened, "stays");
    const theirs = familyWithRows(opened, "theirs");
    const leavingId = anotherMember(opened, rows, "leaving");
    const repository = new SqliteShoppingListRepository(opened.db, nothingMadeThrough);
    const privateId = listOwnedBy(opened, rows, leavingId);
    const sharedId = listOwnedBy(opened, rows, leavingId, "shared");
    const keptPrivateId = listOwnedBy(opened, rows, rows.memberId);
    repository.pin(rows.familyId, privateId, leavingId, new Date(1));
    repository.pin(rows.familyId, sharedId, leavingId, new Date(1));
    repository.pin(rows.familyId, sharedId, rows.memberId, new Date(1));
    repository.pin(rows.familyId, rows.listId, leavingId, new Date(1));

    opened.db.transaction((tx) => deleteMemberShoppingData(tx, rows.familyId, leavingId));

    expect(repository.findList(rows.familyId, privateId)).toBeUndefined();
    expect(repository.itemsOf(rows.familyId, privateId)).toEqual([]);
    expect(repository.findList(rows.familyId, sharedId)?.ownerId).toBe(leavingId);
    expect(repository.itemsOf(rows.familyId, sharedId).map((each) => each.addedBy)).toEqual([
      leavingId,
    ]);
    expect(repository.findList(rows.familyId, keptPrivateId)).toBeDefined();
    expect(repository.isPinned(rows.familyId, sharedId, rows.memberId)).toBe(true);
    expect(repository.isPinned(rows.familyId, sharedId, leavingId)).toBe(false);
    expect(repository.isPinned(rows.familyId, rows.listId, leavingId)).toBe(false);
    expect(pinCount(opened, rows.familyId)).toBe(1);
    expect(countsOf(opened, rows.familyId)).toEqual({ lists: 3, items: 4, orders: 0 });
    expect(countsOf(opened, theirs.familyId)).toEqual({ lists: 1, items: 2, orders: 0 });
  });
});
