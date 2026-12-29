import { existsSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pino } from "pino";
import { afterEach, describe, expect, it } from "vitest";
import { FIXTURE_MODULE_KEY, fixtureModule } from "../../../test/fixture-module/index.ts";
import { FakeClock } from "../../test-support/fake-clock.ts";
import {
  migratedDatabase,
  silentLogger,
  temporaryFileStorage,
  type TestFileStorage,
} from "../../test-support/test-app.ts";
import { AuditLog } from "../audit/audit-log.ts";
import type { Database } from "../database/open.ts";
import { DomainEventBus } from "../events/domain-event-bus.ts";
import { ensureInstanceFamily } from "../family.ts";
import type { Logger } from "../logger.ts";
import { NotificationStore } from "../notifications/notification-store.ts";
import type { FileStorage } from "../storage/file-storage.ts";
import { UploadRecords } from "../storage/uploads/upload-records.ts";
import { MemberBars } from "./member-bars.ts";
import { MemberRemoval, type MemberDataRemoval } from "./member-removal.ts";
import type { MemberRemovedContext, ModuleDefinition } from "./module-definition.ts";
import { ModulePermissions, type PermissionHolder } from "./module-permissions.ts";
import { ModuleRegistry } from "./module-registry.ts";

const OTHER_MODULE_KEY = "other-notes";

const child: PermissionHolder = { memberId: "child-1", role: "child", isAdmin: false };
const otherChild: PermissionHolder = { memberId: "child-2", role: "child", isAdmin: false };

const by = { actorMemberId: "admin-1", origin: { ip: "203.0.113.7", userAgent: "test-agent" } };

const storages: TestFileStorage[] = [];

afterEach(async () => {
  await Promise.all(storages.splice(0).map(async (storage) => storage.close()));
});

interface Setup {
  readonly database: Database;
  readonly familyId: string;
  readonly storage: TestFileStorage;
  readonly permissions: ModulePermissions;
  readonly bars: MemberBars;
  readonly uploads: UploadRecords;
  /** Each handler's call, as `<module>:<familyId>:<memberId>`. */
  readonly calls: string[];
  /** What the fixture's handler names for removal. */
  readonly filesToRemove: string[];
  /** What each module's handler leaves for after the commit, by module key. */
  readonly afterCommits: Map<string, () => void>;
  removal(options?: { readonly files?: FileStorage; readonly logger?: Logger }): MemberRemoval;
}

/** The fixture module and a second one, each recording its handler's calls. */
async function setup(): Promise<Setup> {
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  const storage = await temporaryFileStorage(database);
  storages.push(storage);
  const calls: string[] = [];
  const filesToRemove: string[] = [];
  const afterCommits = new Map<string, () => void>();
  const recording = (definition: ModuleDefinition, files: readonly string[]): ModuleDefinition => ({
    ...definition,
    memberRemoved: (context: MemberRemovedContext) => {
      expect(context.tx).toBe(database.db);
      calls.push(`${definition.key}:${context.familyId}:${context.memberId}`);
      const afterCommit = afterCommits.get(definition.key);
      return afterCommit === undefined
        ? { filesToRemove: files }
        : { filesToRemove: files, afterCommit };
    },
  });
  const registry = new ModuleRegistry([
    recording(fixtureModule(), filesToRemove),
    recording({ ...fixtureModule(), key: OTHER_MODULE_KEY, routes: [], eventTypes: [] }, []),
  ]);
  const clock = new FakeClock();
  const permissions = new ModulePermissions({
    registry,
    db: database.db,
    familyId,
    events: new DomainEventBus(silentLogger),
    clock,
    auditLog: new AuditLog({ db: database.db, familyId, clock }),
  });
  const bars = new MemberBars({
    db: database.db,
    familyId,
    clock,
    publishChanged: () => undefined,
  });
  const notificationStore = new NotificationStore({ db: database.db, familyId });
  return {
    database,
    familyId,
    storage,
    permissions,
    bars,
    uploads: new UploadRecords(database.db, familyId),
    calls,
    filesToRemove,
    afterCommits,
    removal: (options = {}) =>
      new MemberRemoval({
        registry,
        db: database.db,
        files: options.files ?? storage.files,
        permissions,
        bars,
        notifications: {
          deleteMemberData: (tx, memberFamilyId, memberId) => {
            notificationStore.deleteForMember(tx, memberFamilyId, memberId);
          },
        },
        logger: options.logger ?? silentLogger,
      }),
  };
}

async function storeFile(context: Setup, ownerMemberId: string): Promise<string> {
  const file = await context.storage.files.store(Readable.from([Buffer.from("bytes")]), {
    familyId: context.familyId,
    ownerMemberId,
    name: "note.txt",
    mediaType: "text/plain",
  });
  return file.id;
}

function addUpload(context: Setup, memberId: string, incomingId: string): void {
  const now = new Date();
  context.uploads.add({
    id: crypto.randomUUID(),
    memberId,
    incomingId,
    uploadLength: 5,
    fileName: "photo.jpg",
    mediaType: "image/jpeg",
    createdAt: now,
    expiresAt: new Date(now.getTime() + 60_000),
    fileId: null,
    completedAt: null,
  });
}

/** A finished upload of the stored file, which no module claimed yet. */
function addFinishedUpload(context: Setup, memberId: string, fileId: string): void {
  const now = new Date();
  context.uploads.add({
    id: crypto.randomUUID(),
    memberId,
    incomingId: crypto.randomUUID(),
    uploadLength: 5,
    fileName: "note.txt",
    mediaType: "text/plain",
    createdAt: now,
    expiresAt: new Date(now.getTime() + 60_000),
    fileId,
    completedAt: now,
  });
}

function addNotification(context: Setup, memberId: string): void {
  context.database.sqlite
    .prepare(
      `INSERT INTO notifications (id, family_id, member_id, type, module_key, namespace, title_key, created_at)
       VALUES (?, ?, ?, 'fixture.note-added', ?, ?, 'notifications.noteAdded', ?)`,
    )
    .run(
      crypto.randomUUID(),
      context.familyId,
      memberId,
      FIXTURE_MODULE_KEY,
      FIXTURE_MODULE_KEY,
      Date.now(),
    );
}

function countFor(context: Setup, table: string, memberId: string): number {
  return (
    context.database.sqlite
      .prepare<[string], { n: number }>(`SELECT count(*) AS n FROM ${table} WHERE member_id = ?`)
      .get(memberId)?.n ?? 0
  );
}

/** Runs the removal in a transaction of its own, as the accounts module runs it, and commits. */
function removeCommitted(removal: MemberRemoval, familyId: string, database: Database) {
  let removed: MemberDataRemoval | undefined;
  database.sqlite.transaction(() => {
    removed = removal.remove(familyId, child.memberId);
  })();
  if (removed === undefined) throw new Error("The removal answered nothing");
  return removed;
}

describe("MemberRemoval", () => {
  it("removes the member's data in the open transaction, and their files and cached permissions only after it", async () => {
    const context = await setup();
    const { database, familyId, permissions, storage } = context;
    await permissions.setFor(child, { [FIXTURE_MODULE_KEY]: "none" }, by);
    await permissions.setFor(otherChild, { [FIXTURE_MODULE_KEY]: "none" }, by);
    const note = await storeFile(context, child.memberId);
    context.filesToRemove.push(note);
    const incoming = await storage.files.startIncoming();
    const othersIncoming = await storage.files.startIncoming();
    addUpload(context, child.memberId, incoming);
    addUpload(context, otherChild.memberId, othersIncoming);
    addNotification(context, child.memberId);
    addNotification(context, otherChild.memberId);
    context.bars.pick(child.memberId, [FIXTURE_MODULE_KEY]);
    context.bars.pick(otherChild.memberId, [FIXTURE_MODULE_KEY]);

    const removed = removeCommitted(context.removal(), familyId, database);

    expect(context.calls).toEqual([
      `${FIXTURE_MODULE_KEY}:${familyId}:${child.memberId}`,
      `${OTHER_MODULE_KEY}:${familyId}:${child.memberId}`,
    ]);
    expect(removed.filesRemoved).toBe(1);
    expect(countFor(context, "member_module_permissions", child.memberId)).toBe(0);
    expect(countFor(context, "uploads", child.memberId)).toBe(0);
    expect(countFor(context, "notifications", child.memberId)).toBe(0);
    expect(countFor(context, "member_bars", child.memberId)).toBe(0);
    expect(storage.files.getFile(familyId, note)).toBeUndefined();
    // Committed, but nothing has left the disk or the cache yet.
    expect(existsSync(join(storage.dataDir, "files", note))).toBe(true);
    expect(await storage.files.incomingSize(incoming)).toBe(0);
    expect(permissions.permissionFor(child, FIXTURE_MODULE_KEY)).toBe("none");

    await removed.afterCommit();

    expect(existsSync(join(storage.dataDir, "files", note))).toBe(false);
    expect(await storage.files.incomingSize(incoming)).toBeUndefined();
    expect(permissions.permissionFor(child, FIXTURE_MODULE_KEY)).toBe("view");
    // Another member's keep theirs.
    expect(countFor(context, "member_module_permissions", otherChild.memberId)).toBe(1);
    expect(countFor(context, "uploads", otherChild.memberId)).toBe(1);
    expect(countFor(context, "notifications", otherChild.memberId)).toBe(1);
    expect(countFor(context, "member_bars", otherChild.memberId)).toBe(1);
    expect(await storage.files.incomingSize(othersIncoming)).toBe(0);
    expect(permissions.permissionFor(otherChild, FIXTURE_MODULE_KEY)).toBe("none");
  });

  it("deletes the files of the member's finished uploads no module claimed, after the commit", async () => {
    const context = await setup();
    const { database, familyId, storage } = context;
    const unclaimed = await storeFile(context, child.memberId);
    const othersUnclaimed = await storeFile(context, otherChild.memberId);
    addFinishedUpload(context, child.memberId, unclaimed);
    addFinishedUpload(context, otherChild.memberId, othersUnclaimed);

    const removed = removeCommitted(context.removal(), familyId, database);

    expect(removed.filesRemoved).toBe(1);
    expect(countFor(context, "uploads", child.memberId)).toBe(0);
    expect(storage.files.getFile(familyId, unclaimed)).toBeUndefined();
    expect(existsSync(join(storage.dataDir, "files", unclaimed))).toBe(true);

    await removed.afterCommit();

    expect(existsSync(join(storage.dataDir, "files", unclaimed))).toBe(false);
    // Another member's upload stays theirs to send.
    expect(countFor(context, "uploads", otherChild.memberId)).toBe(1);
    expect(storage.files.getFile(familyId, othersUnclaimed)).toBeDefined();
    expect(existsSync(join(storage.dataDir, "files", othersUnclaimed))).toBe(true);
  });

  it("leaves everything as it was when the transaction rolls back", async () => {
    const context = await setup();
    const { database, familyId, permissions, storage } = context;
    await permissions.setFor(child, { [FIXTURE_MODULE_KEY]: "none" }, by);
    const note = await storeFile(context, child.memberId);
    context.filesToRemove.push(note);
    const incoming = await storage.files.startIncoming();
    addUpload(context, child.memberId, incoming);
    addNotification(context, child.memberId);
    const removal = context.removal();

    expect(() => {
      database.sqlite.transaction(() => {
        removal.remove(familyId, child.memberId);
        throw new Error("Something later in the removal failed");
      })();
    }).toThrow("Something later in the removal failed");

    expect(countFor(context, "member_module_permissions", child.memberId)).toBe(1);
    expect(countFor(context, "uploads", child.memberId)).toBe(1);
    expect(countFor(context, "notifications", child.memberId)).toBe(1);
    expect(storage.files.getFile(familyId, note)).toBeDefined();
    await storage.files.unlinkPending();
    expect(existsSync(join(storage.dataDir, "files", note))).toBe(true);
    expect(await storage.files.incomingSize(incoming)).toBe(0);
  });

  it("logs an unfinished upload it can't discard, and discards the others", async () => {
    const context = await setup();
    const { database, familyId, storage } = context;
    const failing = await storage.files.startIncoming();
    const other = await storage.files.startIncoming();
    addUpload(context, child.memberId, failing);
    addUpload(context, child.memberId, other);
    const files = new Proxy<FileStorage>(storage.files, {
      get(target, property) {
        if (property === "discardIncoming") {
          return async (incomingId: string) => {
            if (incomingId === failing) throw new Error("The disk is read-only");
            await target.discardIncoming(incomingId);
          };
        }
        const value: unknown = Reflect.get(target, property);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const lines: string[] = [];
    const logger = pino({ level: "warn" }, { write: (line: string) => lines.push(line) });

    const removed = removeCommitted(context.removal({ files, logger }), familyId, database);
    await expect(removed.afterCommit()).resolves.toBeUndefined();

    expect(await storage.files.incomingSize(other)).toBeUndefined();
    expect(await storage.files.incomingSize(failing)).toBe(0);
    const logged = lines.map((line): unknown => {
      const entry: unknown = JSON.parse(line);
      return entry;
    });
    expect(logged).toEqual([
      expect.objectContaining({ incomingId: failing, msg: expect.stringContaining("discard") }),
    ]);
  });

  it("runs each module's afterCommit once the removal commits, before its files leave the disk", async () => {
    const context = await setup();
    const { database, familyId, storage } = context;
    const note = await storeFile(context, child.memberId);
    context.filesToRemove.push(note);
    addNotification(context, child.memberId);
    const onDisk = join(storage.dataDir, "files", note);
    const ran: string[] = [];
    for (const key of [FIXTURE_MODULE_KEY, OTHER_MODULE_KEY]) {
      context.afterCommits.set(key, () => {
        // It sees the removal committed, and the files still there.
        expect(database.sqlite.inTransaction).toBe(false);
        expect(countFor(context, "notifications", child.memberId)).toBe(0);
        expect(existsSync(onDisk)).toBe(true);
        ran.push(key);
      });
    }

    const removed = removeCommitted(context.removal(), familyId, database);
    expect(ran).toEqual([]);

    await removed.afterCommit();

    expect(ran).toEqual([FIXTURE_MODULE_KEY, OTHER_MODULE_KEY]);
    expect(existsSync(onDisk)).toBe(false);
  });

  it("never runs a module's afterCommit when the transaction rolls back", async () => {
    const context = await setup();
    const { database, familyId } = context;
    const ran: string[] = [];
    context.afterCommits.set(FIXTURE_MODULE_KEY, () => ran.push(FIXTURE_MODULE_KEY));
    const removal = context.removal();

    expect(() => {
      database.sqlite.transaction(() => {
        removal.remove(familyId, child.memberId);
        throw new Error("Something later in the removal failed");
      })();
    }).toThrow("Something later in the removal failed");

    expect(ran).toEqual([]);
  });

  it("logs a module's afterCommit that throws, and still runs the others and unlinks the files", async () => {
    const context = await setup();
    const { database, familyId, storage } = context;
    const note = await storeFile(context, child.memberId);
    context.filesToRemove.push(note);
    const ran: string[] = [];
    context.afterCommits.set(FIXTURE_MODULE_KEY, () => {
      throw new Error("The live events couldn't be sent");
    });
    context.afterCommits.set(OTHER_MODULE_KEY, () => ran.push(OTHER_MODULE_KEY));
    const lines: string[] = [];
    const logger = pino({ level: "warn" }, { write: (line: string) => lines.push(line) });

    const removed = removeCommitted(context.removal({ logger }), familyId, database);
    await expect(removed.afterCommit()).resolves.toBeUndefined();

    expect(ran).toEqual([OTHER_MODULE_KEY]);
    expect(existsSync(join(storage.dataDir, "files", note))).toBe(false);
    expect(lines.map((line): unknown => JSON.parse(line))).toEqual([
      expect.objectContaining({
        err: expect.objectContaining({ message: "The live events couldn't be sent" }),
        msg: expect.stringContaining("after removing its data"),
      }),
    ]);
  });
});
