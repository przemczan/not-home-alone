import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FakeClock } from "../../test-support/fake-clock.ts";
import { migrationsFolder, silentLogger } from "../../test-support/test-app.ts";
import { migrate } from "../database/migrate.ts";
import { IN_MEMORY, openDatabase, type Database } from "../database/open.ts";
import { BACKUP_LOCK_LEASE_MS, BackupLock, isSnapshotHeld } from "./backup-lock.ts";
import { BackupBusyError } from "./backup-types.ts";

let database: Database;
let clock: FakeClock;
const taken: BackupLock[] = [];

beforeEach(() => {
  database = openDatabase(IN_MEMORY);
  migrate(database, {
    migrationsFolder,
    backupsFolder: "/nonexistent",
    snapshotWorkFolder: "/nonexistent",
    logger: silentLogger,
  });
  clock = new FakeClock();
});

afterEach(() => {
  for (const lock of taken.splice(0)) lock.release();
  database.sqlite.close();
});

function take(holder: string, phase: "snapshot" | "copy" = "snapshot"): BackupLock {
  const lock = BackupLock.take({ database, clock, holder, phase });
  taken.push(lock);
  return lock;
}

function lockRows(): { holder: string; phase: string }[] {
  return database.sqlite
    .prepare<[], { holder: string; phase: string }>("SELECT holder, phase FROM backup_lock")
    .all();
}

describe("the backup lock", () => {
  it("refuses a second take while it is held", () => {
    take("server");

    expect(() => take("command")).toThrow(BackupBusyError);
    expect(lockRows()).toEqual([{ holder: expect.stringMatching(/^server:/), phase: "snapshot" }]);
  });

  it("is taken over once its lease has run out", () => {
    const dead = take("server");
    clock.advance({ ms: BACKUP_LOCK_LEASE_MS + 1 });

    take("command", "copy");
    dead.setPhase("snapshot");

    expect(lockRows()).toEqual([{ holder: expect.stringMatching(/^command:/), phase: "copy" }]);
  });

  it("frees the row on release, but not a lock another holder took over", () => {
    const first = take("server");
    first.release();
    expect(lockRows()).toEqual([]);

    const dead = take("server");
    clock.advance({ ms: BACKUP_LOCK_LEASE_MS + 1 });
    take("command");
    dead.release();

    expect(lockRows()).toEqual([{ holder: expect.stringMatching(/^command:/), phase: "snapshot" }]);
  });

  it("holds the snapshot only in phase snapshot and before its lease ends", () => {
    expect(isSnapshotHeld(database.db, clock.now())).toBe(false);
    const lock = take("server");
    expect(isSnapshotHeld(database.db, clock.now())).toBe(true);

    lock.setPhase("copy");
    expect(isSnapshotHeld(database.db, clock.now())).toBe(false);

    lock.setPhase("snapshot");
    clock.advance({ ms: BACKUP_LOCK_LEASE_MS - 1 });
    expect(isSnapshotHeld(database.db, clock.now())).toBe(true);
    clock.advance({ ms: 1 });
    expect(isSnapshotHeld(database.db, clock.now())).toBe(false);

    lock.release();
    expect(isSnapshotHeld(database.db, new Date(0))).toBe(false);
  });
});
