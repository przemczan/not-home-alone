import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import type { Database } from "../../../../platform/database/open.ts";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { migratedDatabase, temporaryFileStorage } from "../../../../test-support/test-app.ts";
import { shoppingListModule } from "../../index.ts";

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

function countsOf({ sqlite }: Database, familyId: string): { lists: number; items: number } {
  const count = (table: string): number =>
    sqlite
      .prepare<[string], { n: number }>(`SELECT count(*) AS n FROM ${table} WHERE family_id = ?`)
      .get(familyId)?.n ?? 0;
  return { lists: count("shopping_lists"), items: count("shopping_items") };
}

describe("the shopping list's migration", () => {
  it("makes both tables on an empty database, each index led by family_id", () => {
    const { sqlite } = openDatabase();
    for (const table of ["shopping_lists", "shopping_items"]) {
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

describe("deleting the module's data", () => {
  it("removes the family's lists and items only, with no files to remove", async () => {
    const opened = openDatabase();
    const ours = familyWithRows(opened, "ours");
    const theirs = familyWithRows(opened, "theirs");
    const storage = await temporaryFileStorage(opened);
    onTestFinished(() => storage.close());
    const definition = shoppingListModule({
      database: opened,
      clock: new FakeClock(),
      liveEvents: { publish: () => undefined },
      files: storage.files,
      notifications: { notify: async () => undefined, withdraw: () => undefined },
      reminders: { replaceForItem: () => undefined, removeForItem: () => undefined },
      timeZones: { family: () => "UTC", ofMember: () => "UTC" },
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
    expect(countsOf(opened, ours.familyId)).toEqual({ lists: 0, items: 0 });
    expect(countsOf(opened, theirs.familyId)).toEqual({ lists: 1, items: 2 });
  });
});
