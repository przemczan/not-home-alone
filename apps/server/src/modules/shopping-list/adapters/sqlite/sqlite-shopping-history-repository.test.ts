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
import { noMadeThrough } from "../../../../test-support/no-made-through.ts";
import { unusedOutgoingFetch, unusedSeals } from "../../../../test-support/unused-outgoing.ts";
import { unusedEmail } from "../../../../test-support/unused-email.ts";
import { unusedAppPush } from "../../../../test-support/unused-app-push.ts";
import { unusedAppSessions } from "../../../../test-support/unused-app-sessions.ts";
import { unusedFamilyPosts } from "../../../../test-support/unused-family-posts.ts";
import { unusedLinks } from "../../../../test-support/unused-links.ts";
import { unusedMapsFolder } from "../../../../test-support/unused-maps-folder.ts";
import { unusedMedia } from "../../../../test-support/unused-media.ts";
import { newFavourite } from "../../domain/favourite.ts";
import type { HistoryEntry } from "../../domain/history.ts";
import { shoppingListModule } from "../../index.ts";
import { SqliteShoppingHistoryRepository } from "./sqlite-shopping-history-repository.ts";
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

/** A new family's id, its row inserted directly. */
function family({ sqlite }: Database): string {
  const familyId = randomUUID();
  sqlite.prepare("INSERT INTO families (id, created_at) VALUES (?, ?)").run(familyId, 1);
  return familyId;
}

const at = (day: number): Date => new Date(Date.UTC(2026, 2, day));

function entry(familyId: string, fields: Partial<HistoryEntry> = {}): HistoryEntry {
  return {
    id: randomUUID(),
    familyId,
    nameKey: "milk",
    name: "Milk",
    category: "dairy",
    unit: "l",
    lastQuantity: 1.5,
    timesBought: 1,
    lastBoughtAt: at(1),
    updatedAt: at(1),
    ...fields,
  };
}

function rowCount({ sqlite }: Database, table: string, familyId: string): number {
  return (
    sqlite
      .prepare<[string], { n: number }>(`SELECT count(*) AS n FROM ${table} WHERE family_id = ?`)
      .get(familyId)?.n ?? 0
  );
}

describe("the history's migration", () => {
  it("makes both tables, each index led by family_id, and an item uncounted by default", () => {
    const opened = openDatabase();
    for (const table of ["shopping_history", "shopping_favourites"]) {
      const indexes = opened.sqlite
        .prepare<[], { name: string }>(`PRAGMA index_list('${table}')`)
        .all()
        .filter((index) => !index.name.startsWith("sqlite_autoindex"));
      expect(indexes.length, table).toBeGreaterThan(0);
      for (const index of indexes) {
        const [first] = opened.sqlite
          .prepare<[], { name: string }>(`PRAGMA index_info('${index.name}')`)
          .all();
        expect(first?.name, index.name).toBe("family_id");
      }
    }
    const counted = opened.sqlite
      .prepare<[], { dflt_value: string; notnull: number }>(
        "SELECT dflt_value, \"notnull\" FROM pragma_table_info('shopping_items') WHERE name = 'counted_in_history'",
      )
      .get();
    expect(counted).toEqual({ dflt_value: "false", notnull: 1 });
  });

  it("refuses an entry bought fewer than once", () => {
    const opened = openDatabase();
    const repository = new SqliteShoppingHistoryRepository(opened.db);
    expect(() => repository.saveEntry(entry(family(opened), { timesBought: 0 }))).toThrow(
      /CHECK constraint failed/,
    );
  });
});

describe("the history", () => {
  it("saves one entry per name key, replacing it in place", () => {
    const opened = openDatabase();
    const familyId = family(opened);
    const repository = new SqliteShoppingHistoryRepository(opened.db);
    const saved = entry(familyId);
    repository.saveEntry(saved);
    const changed = {
      ...saved,
      name: "milk",
      category: "beverages",
      unit: null,
      lastQuantity: 0.25,
      timesBought: 2,
      lastBoughtAt: at(2),
      updatedAt: at(2),
    } as const;
    // A second id for the same key, as two ticks racing would make, still lands on one row.
    repository.saveEntry({ ...changed, id: randomUUID() });

    expect(repository.findEntry(familyId, "milk")).toEqual(changed);
    expect(repository.entries(familyId, at(1))).toEqual([changed]);
    expect(rowCount(opened, "shopping_history", familyId)).toBe(1);
  });

  it("keeps each family's entries apart", () => {
    const opened = openDatabase();
    const ours = family(opened);
    const theirs = family(opened);
    const repository = new SqliteShoppingHistoryRepository(opened.db);
    const theirEntry = entry(theirs);
    repository.saveEntry(entry(ours));
    repository.saveEntry(theirEntry);

    expect(repository.findEntry(ours, "milk")?.familyId).toBe(ours);
    expect(repository.entries(ours, at(1))).toHaveLength(1);
    expect(repository.removeEntry(ours, theirEntry.id)).toBe(false);
    expect(repository.findEntry(theirs, "milk")).toEqual(theirEntry);
  });

  it("removes an entry by id, saying whether there was one", () => {
    const opened = openDatabase();
    const familyId = family(opened);
    const repository = new SqliteShoppingHistoryRepository(opened.db);
    const saved = entry(familyId);
    repository.saveEntry(saved);

    expect(repository.removeEntry(familyId, saved.id)).toBe(true);
    expect(repository.removeEntry(familyId, saved.id)).toBe(false);
    expect(repository.findEntry(familyId, "milk")).toBeUndefined();
  });

  it("removes the family's entries last bought before the cutoff, and reads from it on", () => {
    const opened = openDatabase();
    const ours = family(opened);
    const theirs = family(opened);
    const repository = new SqliteShoppingHistoryRepository(opened.db);
    const old = entry(ours, { nameKey: "old", lastBoughtAt: at(1) });
    const atCutoff = entry(ours, { nameKey: "at-cutoff", lastBoughtAt: at(2) });
    const recent = entry(ours, { nameKey: "recent", lastBoughtAt: at(3) });
    for (const each of [old, atCutoff, recent, entry(theirs, { lastBoughtAt: at(1) })]) {
      repository.saveEntry(each);
    }

    expect(
      repository
        .entries(ours, at(2))
        .map((each) => each.nameKey)
        .toSorted(),
    ).toEqual(["at-cutoff", "recent"]);
    expect(repository.removeBoughtBefore(ours, at(2))).toBe(1);
    expect(repository.findEntry(ours, "old")).toBeUndefined();
    expect(rowCount(opened, "shopping_history", ours)).toBe(2);
    expect(rowCount(opened, "shopping_history", theirs)).toBe(1);
  });
});

describe("the favourites", () => {
  it("star a name key once, giving the first favourite back", () => {
    const opened = openDatabase();
    const familyId = family(opened);
    const repository = new SqliteShoppingHistoryRepository(opened.db);
    const starred = newFavourite({ id: randomUUID(), familyId, name: "Milk", at: at(1) });

    expect(repository.star(starred)).toEqual(starred);
    expect(
      repository.star(newFavourite({ id: randomUUID(), familyId, name: " milk", at: at(2) })),
    ).toEqual(starred);
    expect(repository.favourites(familyId)).toEqual([starred]);
  });

  it("keep each family's apart, and unstar by id", () => {
    const opened = openDatabase();
    const ours = family(opened);
    const theirs = family(opened);
    const repository = new SqliteShoppingHistoryRepository(opened.db);
    const our = repository.star(
      newFavourite({ id: randomUUID(), familyId: ours, name: "Tea", at: at(1) }),
    );
    const their = repository.star(
      newFavourite({ id: randomUUID(), familyId: theirs, name: "Tea", at: at(1) }),
    );
    expect(their.id).not.toBe(our.id);

    expect(repository.unstar(ours, their.id)).toBe(false);
    expect(repository.unstar(ours, our.id)).toBe(true);
    expect(repository.unstar(ours, our.id)).toBe(false);
    expect(repository.favourites(ours)).toEqual([]);
    expect(repository.favourites(theirs)).toEqual([their]);
  });
});

describe("deleting the module's data", () => {
  it("removes the family's history and favourites only", async () => {
    const opened = openDatabase();
    const ours = family(opened);
    const theirs = family(opened);
    const repository = new SqliteShoppingHistoryRepository(opened.db);
    for (const familyId of [ours, theirs]) {
      repository.saveEntry(entry(familyId));
      repository.star(newFavourite({ id: randomUUID(), familyId, name: "Tea", at: at(1) }));
    }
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

    opened.db.transaction((tx) => definition.deleteData({ tx, familyId: ours }));

    expect(rowCount(opened, "shopping_history", ours)).toBe(0);
    expect(rowCount(opened, "shopping_favourites", ours)).toBe(0);
    expect(rowCount(opened, "shopping_history", theirs)).toBe(1);
    expect(rowCount(opened, "shopping_favourites", theirs)).toBe(1);
  });
});
