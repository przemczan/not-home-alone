import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeClock } from "../../test-support/fake-clock.ts";
import { migrationsFolder, silentLogger } from "../../test-support/test-app.ts";
import { migrate } from "../database/migrate.ts";
import { openDatabase, type Database } from "../database/open.ts";
import type { NotificationRequest } from "../notifications/notification-recipients.ts";
import { dataPaths, ensureDataFolders, type DataPaths } from "../paths.ts";
import { LocalDiskFileStorage } from "../storage/local-disk-file-storage.ts";
import { BackupLock, isSnapshotHeld } from "./backup-lock.ts";
import { BackupService, type BackupServiceDependencies } from "./backup-service.ts";
import { BackupBusyError, SnapshotFailedError } from "./backup-types.ts";
import { nodeTargetFs, type TargetFs } from "./target.ts";

const SECRET_KEY = new Uint8Array(32).fill(7);
const TARGET_DEVICE = 4242;

let root: string;
let dataDir: string;
let targetFolder: string;
let paths: DataPaths;
let clock: FakeClock;
let database: Database;
let files: LocalDiskFileStorage;
let delivered: NotificationRequest[];
let checks: number;
/** What the fake target does: mounted and writable unless a test says otherwise. */
let targetState: "ok" | "not-mounted" | "read-only" | "io-error";

/** The real filesystem, with the target on a disk of its own, which tests unmount or break. */
const targetFs: TargetFs = {
  ...nodeTargetFs,
  stat: async (path) => {
    const stats = await nodeTargetFs.stat(path);
    const onTarget = path === targetFolder && targetState !== "not-mounted";
    return onTarget ? { ...stats, device: TARGET_DEVICE } : stats;
  },
  probeWrite: async (folder) => {
    if (targetState === "read-only") throw Object.assign(new Error("EROFS"), { code: "EROFS" });
    await nodeTargetFs.probeWrite(folder);
  },
  createPrivateFile: async (path) => {
    if (targetState === "io-error") throw Object.assign(new Error("EIO"), { code: "EIO" });
    return nodeTargetFs.createPrivateFile(path);
  },
};

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "nothomealone-backup-service-"));
  dataDir = join(root, "data");
  targetFolder = join(root, "target");
  await mkdir(targetFolder);
  paths = dataPaths(dataDir);
  ensureDataFolders(paths);
  clock = new FakeClock("2026-12-12T03:00:00.000Z");
  database = openDatabase(paths.database);
  migrate(database, {
    migrationsFolder,
    backupsFolder: paths.backups,
    snapshotWorkFolder: paths.snapshotWork,
    logger: silentLogger,
  });
  files = new LocalDiskFileStorage({ database, paths, logger: silentLogger, clock });
  delivered = [];
  checks = 0;
  targetState = "ok";
});

afterEach(async () => {
  await files.close();
  database.sqlite.close();
  await rm(root, { recursive: true, force: true });
});

function newService(overrides: Partial<BackupServiceDependencies> = {}): BackupService {
  return new BackupService({
    database,
    files,
    paths,
    dataFolder: dataDir,
    secretKey: SECRET_KEY,
    release: "2026.12.1",
    freeSpaceWatch: {
      check: () => {
        checks += 1;
        return Promise.resolve();
      },
    },
    delivery: {
      deliver: (request) => {
        delivered.push(request);
        return Promise.resolve();
      },
    },
    clock,
    logger: silentLogger,
    holder: "test",
    targetFs,
    ...overrides,
  });
}

/** A service whose snapshots fail: the stored files' folder is missing. */
function failingService(): BackupService {
  return newService({ paths: { ...paths, files: join(root, "missing") } });
}

function nextDay(): void {
  clock.advance({ days: 1 });
}

describe("the daily backup", () => {
  it("keeps as many archives as the admin set", async () => {
    const service = newService();
    await service.setTarget(targetFolder);
    service.changeRetention(
      { dailyAndManual: 7, preUpdate: 3, preRestore: 3, archives: 1 },
      "admin",
    );

    await service.runDaily("2026-12-12");
    nextDay();
    const latest = await service.runDaily("2026-12-13");

    expect(await readdir(targetFolder)).toEqual([latest.archive?.name]);
    expect(await service.listSnapshots()).toHaveLength(2);
  });

  it("takes a snapshot, writes its archive and records both, sending nothing", async () => {
    const service = newService();
    await service.setTarget(targetFolder);

    const result = await service.runDaily("2026-12-12");

    expect(result.failure).toBeUndefined();
    expect(result.snapshot?.kind).toBe("daily");
    expect(result.archive?.name).toBe("nothomealone-20261212T030000000Z.tar");
    expect(await readdir(targetFolder)).toEqual([result.archive?.name]);
    expect(service.status()).toEqual({
      lastSnapshot: {
        at: clock.now(),
        kind: "daily",
        outcome: "ok",
        reason: null,
        bytes: result.snapshot?.bytes,
      },
      lastArchive: { at: clock.now(), outcome: "ok", reason: null },
      lastDailyDay: "2026-12-12",
      dailyFailure: undefined,
    });
    expect(await service.listArchives()).toEqual([result.archive]);
    expect(await service.listSnapshots()).toEqual([result.snapshot]);
    expect(delivered).toEqual([]);
    expect(checks).toBe(1);
  });

  it("counts a day with no target as a success, recording no archive", async () => {
    const service = newService();

    const result = await service.runDaily("2026-12-12");

    expect(result).toMatchObject({ archive: undefined, failure: undefined });
    expect(service.status().lastArchive).toBeUndefined();
    expect(await service.listArchives()).toEqual([]);
    expect(delivered).toEqual([]);
  });

  it("alerts once for a failed snapshot, and again on the next failed day", async () => {
    const result = await failingService().runDaily("2026-12-12");
    await failingService().runDaily("2026-12-12");

    expect(result).toMatchObject({ snapshot: undefined, archive: undefined });
    expect(result.failure).toBe("snapshot-failed");
    expect(delivered).toEqual([
      {
        type: "backup-failed",
        recipients: { kind: "admins" },
        params: { context: "snapshot-failed", day: "2026-12-12" },
        link: "/settings/backups",
      },
    ]);
    expect(newService().status()).toMatchObject({
      lastSnapshot: {
        kind: "daily",
        outcome: "failed",
        reason: expect.stringMatching(/^The snapshot failed/),
        bytes: null,
      },
      lastDailyDay: "2026-12-12",
      dailyFailure: "snapshot-failed",
    });

    nextDay();
    await failingService().runDaily("2026-12-13");

    expect(delivered.map((request) => request.params)).toEqual([
      { context: "snapshot-failed", day: "2026-12-12" },
      { context: "snapshot-failed", day: "2026-12-13" },
    ]);
  });

  it("doesn't try the copy when the snapshot failed, and lets held deletions go", async () => {
    const service = failingService();
    await service.setTarget(targetFolder);
    // Whether the lock still held the snapshot phase at each unlink pass asked for.
    const heldAtUnlink: boolean[] = [];
    const unlinkPending = files.unlinkPending.bind(files);
    vi.spyOn(files, "unlinkPending").mockImplementation(() => {
      heldAtUnlink.push(isSnapshotHeld(database.db, clock.now()));
      return unlinkPending();
    });

    await service.runDaily("2026-12-12");

    expect(service.status().lastArchive).toBeUndefined();
    expect(await readdir(targetFolder)).toEqual([]);
    expect(heldAtUnlink.at(-1)).toBe(false);
  });

  it("records a copy the target check stopped as skipped, with its problem as the reason", async () => {
    const service = newService();
    await service.setTarget(targetFolder);
    targetState = "not-mounted";

    const result = await service.runDaily("2026-12-12");

    expect(result.snapshot).toBeDefined();
    expect(result.failure).toBe("not-mounted");
    expect(service.status().lastArchive).toEqual({
      at: clock.now(),
      outcome: "skipped",
      reason: "not-mounted",
    });
    expect(delivered.map((request) => request.params)).toEqual([
      { context: "not-mounted", day: "2026-12-12" },
    ]);
  });

  it("records a write that failed as failed, alerting not-writable when the target isn't at fault", async () => {
    const service = newService();
    await service.setTarget(targetFolder);
    targetState = "io-error";

    const result = await service.runDaily("2026-12-12");

    expect(result.failure).toBe("not-writable");
    expect(service.status().lastArchive).toEqual({
      at: clock.now(),
      outcome: "failed",
      reason: expect.stringMatching(/couldn't be written/),
    });
    expect(delivered.map((request) => request.params)).toEqual([
      { context: "not-writable", day: "2026-12-12" },
    ]);
  });

  it("alerts with the target's problem when the check finds a read-only target", async () => {
    const service = newService();
    await service.setTarget(targetFolder);
    targetState = "read-only";

    expect((await service.runDaily("2026-12-12")).failure).toBe("not-writable");
    expect(service.status().lastArchive?.outcome).toBe("skipped");
  });

  it("sends backups-work-again once after a failed day, and never without one", async () => {
    const service = newService();
    await service.setTarget(targetFolder);
    await service.runDaily("2026-12-11");
    expect(delivered).toEqual([]);

    nextDay();
    targetState = "not-mounted";
    await service.runDaily("2026-12-12");
    nextDay();
    targetState = "ok";
    await service.runDaily("2026-12-13");
    nextDay();
    await service.runDaily("2026-12-14");

    expect(delivered.map((request) => request.type)).toEqual([
      "backup-failed",
      "backups-work-again",
    ]);
    expect(delivered[1]).toEqual({
      type: "backups-work-again",
      recipients: { kind: "admins" },
      link: "/settings/backups",
    });
    expect(service.status().dailyFailure).toBeUndefined();
  });

  it("logs a delivery that fails, and still alerts the day once", async () => {
    const service = failingService();
    const failingDelivery = newService({
      paths: { ...paths, files: join(root, "missing") },
      delivery: { deliver: () => Promise.reject(new Error("no channel")) },
    });

    await expect(failingDelivery.runDaily("2026-12-12")).resolves.toMatchObject({
      failure: "snapshot-failed",
    });
    await service.runDaily("2026-12-12");

    expect(delivered).toEqual([]);
  });

  it("throws BackupBusyError while another backup holds the lock, recording and checking nothing", async () => {
    const other = BackupLock.take({ database, clock, holder: "other", phase: "snapshot" });
    try {
      await expect(newService().runDaily("2026-12-12")).rejects.toBeInstanceOf(BackupBusyError);
      await expect(newService().takeSnapshot("manual")).rejects.toBeInstanceOf(BackupBusyError);
    } finally {
      other.release();
    }

    expect(newService().status()).toEqual({
      lastSnapshot: undefined,
      lastArchive: undefined,
      lastDailyDay: undefined,
      dailyFailure: undefined,
    });
    expect(checks).toBe(0);
    expect(delivered).toEqual([]);
  });

  it("releases the lock after each run", async () => {
    const service = newService();
    await service.runDaily("2026-12-12");
    await failingService().runDaily("2026-12-12");

    nextDay();
    expect((await service.runDaily("2026-12-13")).snapshot).toBeDefined();
  });
});

describe("a manual or pre-update snapshot", () => {
  it.each(["manual", "pre-update"] as const)(
    "records a %s snapshot and checks the free space, sending nothing",
    async (kind) => {
      const service = newService();
      await service.setTarget(targetFolder);

      const snapshot = await service.takeSnapshot(kind);

      expect(snapshot.kind).toBe(kind);
      expect(service.status().lastSnapshot).toEqual({
        at: snapshot.takenAt,
        kind,
        outcome: "ok",
        reason: null,
        bytes: snapshot.bytes,
      });
      // No copy off the server: that is the daily run's.
      expect(await readdir(targetFolder)).toEqual([]);
      expect(service.status().lastDailyDay).toBeUndefined();
      expect(checks).toBe(1);
      expect(delivered).toEqual([]);
    },
  );

  it.each(["manual", "pre-update"] as const)(
    "records a failed %s snapshot and checks the free space, sending nothing",
    async (kind) => {
      await expect(failingService().takeSnapshot(kind)).rejects.toBeInstanceOf(SnapshotFailedError);

      expect(newService().status()).toMatchObject({
        lastSnapshot: { kind, outcome: "failed" },
        lastDailyDay: undefined,
        dailyFailure: undefined,
      });
      expect(checks).toBe(1);
      expect(delivered).toEqual([]);
    },
  );

  it("logs a free space check that rejects, and still answers the snapshot", async () => {
    const service = newService({
      freeSpaceWatch: { check: () => Promise.reject(new Error("database is locked")) },
    });

    await expect(service.takeSnapshot("manual")).resolves.toMatchObject({ kind: "manual" });
  });
});

describe("the target", () => {
  it("sets, shows and clears the target, with its free space", async () => {
    const service = newService();
    expect(service.currentTarget()).toBeUndefined();
    expect(await service.targetFreeBytes()).toBeUndefined();

    const target = await service.setTarget(targetFolder);

    expect(service.currentTarget()).toEqual(target);
    expect(await service.targetFreeBytes()).toEqual(expect.any(Number));
    service.clearTarget();
    expect(service.currentTarget()).toBeUndefined();
  });

  it("lists no archives when the target folder can't be read", async () => {
    const service = newService();
    await service.setTarget(targetFolder);
    await rm(targetFolder, { recursive: true });

    expect(await service.listArchives()).toEqual([]);
  });
});
