import { existsSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { sql } from "drizzle-orm";
import { pino } from "pino";
import { afterEach, describe, expect, it } from "vitest";
import { FIXTURE_MODULE_KEY, fixtureModule } from "../../../test/fixture-module/index.ts";
import {
  migratedDatabase,
  silentLogger,
  temporaryFileStorage,
  type TestFileStorage,
} from "../../test-support/test-app.ts";
import type { Database } from "../database/open.ts";
import { ensureInstanceFamily } from "../family.ts";
import type { Logger } from "../logger.ts";
import type { NotificationsPlatform } from "../notifications/notifications-platform.ts";
import { NotificationStore } from "../notifications/notification-store.ts";
import type { ModuleDataContext, ModuleDefinition } from "./module-definition.ts";
import { ModuleDataDeletion } from "./module-data-deletion.ts";
import { ModuleRegistry } from "./module-registry.ts";

const OTHER_MODULE_KEY = "other-notes";

const storages: TestFileStorage[] = [];

afterEach(async () => {
  await Promise.all(storages.splice(0).map(async (storage) => storage.close()));
});

interface Setup {
  readonly database: Database;
  readonly familyId: string;
  readonly storage: TestFileStorage;
  /** The files the fixture's `deleteData` names for removal. */
  readonly filesToRemove: string[];
  /** Makes the fixture's `deleteData` throw once it has deleted its rows. */
  failDeleteData: boolean;
  /** What the fixture's `deleteData` leaves for after the commit, when set. */
  afterCommit: (() => void) | undefined;
  deletion(
    notifications?: Pick<NotificationsPlatform, "deleteForModule">,
    logger?: Logger,
  ): ModuleDataDeletion;
}

/**
 * The fixture module keeping its notes in a table of its own, and a second module; the fixture's
 * `deleteData` deletes its notes in the transaction it is given.
 */
async function setup(): Promise<Setup> {
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  const storage = await temporaryFileStorage(database);
  storages.push(storage);
  database.sqlite.exec("CREATE TABLE fixture_notes (id TEXT PRIMARY KEY, family_id TEXT NOT NULL)");
  database.sqlite
    .prepare("INSERT INTO fixture_notes VALUES ('note-1', ?), ('note-2', ?)")
    .run(familyId, familyId);
  const store = new NotificationStore({ db: database.db, familyId });
  const context: Setup = {
    database,
    familyId,
    storage,
    filesToRemove: [],
    failDeleteData: false,
    afterCommit: undefined,
    deletion: (notifications, logger = silentLogger) =>
      new ModuleDataDeletion({
        registry,
        database,
        familyId,
        files: storage.files,
        notifications: notifications ?? {
          deleteForModule: (tx, moduleFamilyId, moduleKey) => {
            store.deleteForModule(tx, moduleFamilyId, moduleKey);
          },
        },
        madeThrough: { deleteForModule: () => undefined },
        logger,
      }),
  };
  const fixture: ModuleDefinition = {
    ...fixtureModule(),
    deleteData: ({ tx, familyId: moduleFamilyId }: ModuleDataContext) => {
      tx.run(sql`DELETE FROM fixture_notes WHERE family_id = ${moduleFamilyId}`);
      if (context.failDeleteData) throw new Error("The module's data couldn't be deleted");
      const { filesToRemove, afterCommit } = context;
      return afterCommit === undefined ? { filesToRemove } : { filesToRemove, afterCommit };
    },
  };
  const registry = new ModuleRegistry([
    fixture,
    { ...fixtureModule(), key: OTHER_MODULE_KEY, routes: [], eventTypes: [] },
  ]);
  return context;
}

function addNotification(context: Setup, moduleKey: string): void {
  context.database.sqlite
    .prepare(
      `INSERT INTO notifications (id, family_id, member_id, type, module_key, namespace, title_key, created_at)
       VALUES (?, ?, 'member-1', ?, ?, ?, 'notifications.noteAdded', ?)`,
    )
    .run(
      crypto.randomUUID(),
      context.familyId,
      `${moduleKey}.note-added`,
      moduleKey,
      moduleKey,
      Date.now(),
    );
}

function notesLeft(context: Setup): number {
  return (
    context.database.sqlite
      .prepare<[], { n: number }>("SELECT count(*) AS n FROM fixture_notes")
      .get()?.n ?? 0
  );
}

/** How many notifications each module has left, the platform's as `platform`. */
function notificationsLeft(context: Setup): Record<string, number> {
  return Object.fromEntries(
    context.database.sqlite
      .prepare<[], { moduleKey: string | null; n: number }>(
        "SELECT module_key AS moduleKey, count(*) AS n FROM notifications GROUP BY module_key ORDER BY module_key",
      )
      .all()
      .map((row) => [row.moduleKey ?? "platform", row.n]),
  );
}

async function storeFile(context: Setup): Promise<string> {
  const file = await context.storage.files.store(Readable.from([Buffer.from("bytes")]), {
    familyId: context.familyId,
    ownerMemberId: "member-1",
    name: "note.txt",
    mediaType: "text/plain",
  });
  return file.id;
}

function addPlatformNotification(context: Setup): void {
  context.database.sqlite
    .prepare(
      `INSERT INTO notifications (id, family_id, member_id, type, module_key, namespace, title_key, created_at)
       VALUES (?, ?, 'member-1', 'backup-failed', NULL, 'notifications', 'backupFailed.title', ?)`,
    )
    .run(crypto.randomUUID(), context.familyId, Date.now());
}

describe("ModuleDataDeletion", () => {
  it("deletes the module's data and its notifications together, and its files once committed", async () => {
    const context = await setup();
    addNotification(context, FIXTURE_MODULE_KEY);
    addNotification(context, FIXTURE_MODULE_KEY);
    addNotification(context, OTHER_MODULE_KEY);
    addPlatformNotification(context);
    const note = await storeFile(context);
    context.filesToRemove.push(note);
    const onDisk = join(context.storage.dataDir, "files", note);

    await context.deletion().delete(FIXTURE_MODULE_KEY);

    expect(notesLeft(context)).toBe(0);
    expect(notificationsLeft(context)).toEqual({ [OTHER_MODULE_KEY]: 1, platform: 1 });
    expect(context.storage.files.getFile(context.familyId, note)).toBeUndefined();
    expect(existsSync(onDisk)).toBe(false);
  });

  it("rolls back the module's data, its notifications and its files when deleteData throws", async () => {
    const context = await setup();
    addNotification(context, FIXTURE_MODULE_KEY);
    const note = await storeFile(context);
    context.filesToRemove.push(note);
    context.failDeleteData = true;

    await expect(context.deletion().delete(FIXTURE_MODULE_KEY)).rejects.toThrow(
      "The module's data couldn't be deleted",
    );

    expect(notesLeft(context)).toBe(2);
    expect(notificationsLeft(context)).toEqual({ [FIXTURE_MODULE_KEY]: 1 });
    expect(context.storage.files.getFile(context.familyId, note)).toBeDefined();
    await context.storage.files.unlinkPending();
    expect(existsSync(join(context.storage.dataDir, "files", note))).toBe(true);
  });

  it("rolls back the module's data when deleting its notifications fails", async () => {
    const context = await setup();
    addNotification(context, FIXTURE_MODULE_KEY);
    const store = new NotificationStore({ db: context.database.db, familyId: context.familyId });

    await expect(
      context
        .deletion({
          deleteForModule: (tx, familyId, moduleKey) => {
            store.deleteForModule(tx, familyId, moduleKey);
            throw new Error("The notifications couldn't be deleted");
          },
        })
        .delete(FIXTURE_MODULE_KEY),
    ).rejects.toThrow("The notifications couldn't be deleted");

    expect(notesLeft(context)).toBe(2);
    expect(notificationsLeft(context)).toEqual({ [FIXTURE_MODULE_KEY]: 1 });
  });

  it("throws for a module the registry doesn't know, deleting nothing", async () => {
    const context = await setup();
    addNotification(context, FIXTURE_MODULE_KEY);
    addNotification(context, "no-such-module");

    await expect(context.deletion().delete("no-such-module")).rejects.toThrow(
      "No module has the key no-such-module",
    );

    expect(notesLeft(context)).toBe(2);
    expect(notificationsLeft(context)).toEqual({ [FIXTURE_MODULE_KEY]: 1, "no-such-module": 1 });
  });

  it("runs the module's afterCommit once the deletion commits, before its files leave the disk", async () => {
    const context = await setup();
    const note = await storeFile(context);
    context.filesToRemove.push(note);
    const onDisk = join(context.storage.dataDir, "files", note);
    let ran = 0;
    context.afterCommit = () => {
      expect(context.database.sqlite.inTransaction).toBe(false);
      expect(notesLeft(context)).toBe(0);
      expect(existsSync(onDisk)).toBe(true);
      ran += 1;
    };

    await context.deletion().delete(FIXTURE_MODULE_KEY);

    expect(ran).toBe(1);
    expect(existsSync(onDisk)).toBe(false);
  });

  it("never runs the module's afterCommit when the deletion rolls back", async () => {
    const context = await setup();
    let ran = 0;
    context.afterCommit = () => {
      ran += 1;
    };
    context.failDeleteData = true;

    await expect(context.deletion().delete(FIXTURE_MODULE_KEY)).rejects.toThrow(
      "The module's data couldn't be deleted",
    );

    expect(ran).toBe(0);
  });

  it("logs an afterCommit that throws, and still unlinks the files", async () => {
    const context = await setup();
    const note = await storeFile(context);
    context.filesToRemove.push(note);
    context.afterCommit = () => {
      throw new Error("The live events couldn't be sent");
    };
    const lines: string[] = [];
    const logger = pino({ level: "warn" }, { write: (line: string) => lines.push(line) });

    await expect(
      context.deletion(undefined, logger).delete(FIXTURE_MODULE_KEY),
    ).resolves.toBeUndefined();

    expect(notesLeft(context)).toBe(0);
    expect(existsSync(join(context.storage.dataDir, "files", note))).toBe(false);
    expect(lines.map((line): unknown => JSON.parse(line))).toEqual([
      expect.objectContaining({
        err: expect.objectContaining({ message: "The live events couldn't be sent" }),
        msg: expect.stringContaining("after removing its data"),
      }),
    ]);
  });
});
