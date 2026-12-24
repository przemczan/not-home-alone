import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import BetterSqlite3 from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeClock } from "../../test-support/fake-clock.ts";
import { migrationsFolder, silentLogger } from "../../test-support/test-app.ts";
import { migrate } from "../database/migrate.ts";
import { openDatabase, type Database, type Sqlite } from "../database/open.ts";
import { ensureInstanceFamily } from "../family.ts";
import { dataPaths, ensureDataFolders, type DataPaths } from "../paths.ts";
import type { FileStorage } from "../storage/file-storage.ts";
import { LocalDiskFileStorage } from "../storage/local-disk-file-storage.ts";
import { BackupLock, isSnapshotHeld } from "./backup-lock.ts";
import { DEFAULT_BACKUP_RETENTION } from "./backup-retention-store.ts";
import { SnapshotFailedError } from "./backup-types.ts";
import { incomingSnapshotName, snapshotName } from "./layout.ts";
import { listSnapshots, takeSnapshot, type SnapshotDependencies } from "./snapshot.ts";

let dataDir: string;
let paths: DataPaths;
let clock: FakeClock;
let database: Database;
let files: LocalDiskFileStorage;
let familyId: string;
let lock: BackupLock;

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "nothomealone-snapshot-"));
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
  familyId = ensureInstanceFamily(database.db);
  lock = BackupLock.take({ database, clock, holder: "test", phase: "snapshot" });
});

afterEach(async () => {
  lock.release();
  await files.close();
  database.sqlite.close();
  await rm(dataDir, { recursive: true, force: true });
});

function deps(overrides: Partial<SnapshotDependencies> = {}): SnapshotDependencies {
  return {
    database,
    files,
    paths,
    clock,
    retention: () => DEFAULT_BACKUP_RETENTION,
    logger: silentLogger,
    ...overrides,
  };
}

async function store(content: string): Promise<string> {
  const stored = await files.store(Readable.from([Buffer.from(content)]), {
    familyId,
    ownerMemberId: randomUUID(),
    name: "receipt.txt",
    mediaType: "text/plain",
  });
  return stored.id;
}

function integrityOfCopy(snapshotPath: string): unknown {
  const copy = new BetterSqlite3(join(snapshotPath, "nothomealone.sqlite"), { readonly: true });
  try {
    return copy.pragma("integrity_check", { simple: true });
  } finally {
    copy.close();
  }
}

/** The ids the snapshot's database copy names in its `files` table. */
function fileIdsInCopy(snapshotPath: string): string[] {
  const copy = new BetterSqlite3(join(snapshotPath, "nothomealone.sqlite"));
  try {
    return copy
      .prepare<[], { id: string }>("SELECT id FROM files ORDER BY id")
      .all()
      .map((row) => row.id);
  } finally {
    copy.close();
  }
}

function lockPhase(): string | undefined {
  return database.sqlite.prepare<[], { phase: string }>("SELECT phase FROM backup_lock").get()
    ?.phase;
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

async function backupsEntries(): Promise<string[]> {
  return (await readdir(paths.backups)).filter((name) => !name.startsWith("pre-migration-"));
}

describe("taking a snapshot", () => {
  it("copies the rows and hard-links the files, privately, and moves the lock to copy", async () => {
    const ids = [await store("milk"), await store("eggs and bread")];

    const snapshot = await takeSnapshot(deps(), lock, "manual");

    const name = snapshotName("manual", clock.now());
    expect(snapshot).toEqual({
      name,
      kind: "manual",
      takenAt: clock.now(),
      path: join(paths.backups, name),
      bytes: expect.any(Number),
    });
    expect(fileIdsInCopy(snapshot.path)).toEqual(ids.toSorted());
    const copied = await stat(join(snapshot.path, "nothomealone.sqlite"));
    expect(snapshot.bytes).toBe(copied.size + 4 + 14);
    for (const id of ids) {
      const linked = await stat(join(snapshot.path, "files", id));
      expect(linked.ino).toBe((await stat(join(paths.files, id))).ino);
    }
    expect(copied.mode & 0o777).toBe(0o600);
    expect(integrityOfCopy(snapshot.path)).toBe("ok");
    expect(await readdir(paths.snapshotWork)).toEqual([]);
    expect((await stat(snapshot.path)).mode & 0o777).toBe(0o700);
    expect((await stat(join(snapshot.path, "files"))).mode & 0o777).toBe(0o700);
    expect(lockPhase()).toBe("copy");
    expect(await backupsEntries()).toEqual([name]);
    expect(await listSnapshots(paths.backups)).toEqual([snapshot]);
  });

  it("leaves the map file in <data>/maps/ out", async () => {
    await mkdir(paths.maps, { recursive: true });
    await writeFile(join(paths.maps, "map.json"), "{}");
    await writeFile(join(paths.maps, "map-3f2c8a5e-8d1b-4b7a-9c1e-2a4f6b8d0e12.pmtiles"), "tiles");

    const snapshot = await takeSnapshot(deps(), lock, "manual");

    expect((await readdir(snapshot.path)).toSorted()).toEqual(["files", "nothomealone.sqlite"]);
    expect(await readdir(join(snapshot.path, "files"))).toEqual([]);
    expect(snapshot.bytes).toBe((await stat(join(snapshot.path, "nothomealone.sqlite"))).size);
  });

  it("removes incoming folders and work files a dead run left", async () => {
    const stale = join(paths.backups, incomingSnapshotName("daily-20261211T030000000Z"));
    await mkdir(join(stale, "files"), { recursive: true });
    await writeFile(join(stale, "nothomealone.sqlite"), "half a copy");
    await writeFile(join(paths.snapshotWork, "daily-20261211T030000000Z.sqlite"), "half a copy");

    const snapshot = await takeSnapshot(deps(), lock, "daily");

    expect(await backupsEntries()).toEqual([snapshot.name]);
    expect(await readdir(paths.snapshotWork)).toEqual([]);
  });

  it("keeps the newest 7 daily and manual snapshots, listed newest first", async () => {
    const names: string[] = [];
    for (let run = 0; run < 8; run++) {
      names.push((await takeSnapshot(deps(), lock, run === 0 ? "daily" : "manual")).name);
      clock.advance({ minutes: 1 });
    }

    const listed = await listSnapshots(paths.backups);

    expect(listed.map((snapshot) => snapshot.name)).toEqual(names.slice(1).toReversed());
    expect(await exists(join(paths.backups, names[0] ?? ""))).toBe(false);
  });

  it("keeps a file deleted during the snapshot until it is done, and links every file the copy names", async () => {
    const deletedBeforeCopy = await store("milk");
    const deletedAfterCopy = await store("eggs");
    const kept = await store("bread");
    const holding: Pick<FileStorage, "takeSnapshotHold"> = {
      takeSnapshotHold: () => {
        const hold = files.takeSnapshotHold();
        files.deleteFile(familyId, deletedBeforeCopy);
        return hold;
      },
    };
    // Runs the copy, then deletes a file it names before the files are linked.
    const sqlite = new Proxy(database.sqlite, {
      get(target, property, receiver) {
        if (property !== "exec") return Reflect.get(target, property, receiver) as unknown;
        return (source: string) => {
          target.exec(source);
          files.deleteFile(familyId, deletedAfterCopy);
          return target;
        };
      },
    }) satisfies Sqlite;
    const unlinks = vi.spyOn(files, "unlinkPending");

    const snapshot = await takeSnapshot(
      deps({ files: holding, database: { ...database, sqlite } }),
      lock,
      "daily",
    );

    const named = fileIdsInCopy(snapshot.path);
    expect(named).toEqual([deletedAfterCopy, kept].toSorted());
    const linked = await readdir(join(snapshot.path, "files"));
    expect(linked).toEqual(expect.arrayContaining(named));
    // The release after the phase moved to copy unlinks them in the store, not in the snapshot.
    expect(unlinks).toHaveBeenCalled();
    await vi.waitFor(async () => {
      expect(await exists(join(paths.files, deletedBeforeCopy))).toBe(false);
      expect(await exists(join(paths.files, deletedAfterCopy))).toBe(false);
    });
    expect(await exists(join(snapshot.path, "files", deletedAfterCopy))).toBe(true);
    expect(await exists(join(paths.files, kept))).toBe(true);
  });

  it("removes the incoming folder, releases the hold and leaves the lock in snapshot when it fails", async () => {
    await store("milk");
    const release = vi.fn<() => void>();
    const failing = deps({
      files: { takeSnapshotHold: () => ({ release }) },
      // The copy is written, then reading the stored files fails.
      paths: { ...paths, files: join(dataDir, "missing") },
    });

    const attempt = takeSnapshot(failing, lock, "manual");

    await expect(attempt).rejects.toBeInstanceOf(SnapshotFailedError);
    await expect(attempt).rejects.toMatchObject({ cause: { code: "ENOENT" } });
    expect(release).toHaveBeenCalledOnce();
    expect(await backupsEntries()).toEqual([]);
    expect(lockPhase()).toBe("snapshot");
    expect(isSnapshotHeld(database.db, clock.now())).toBe(true);
  });

  it("fails as a snapshot when the database can't be copied", async () => {
    const sqlite = new Proxy(database.sqlite, {
      get(target, property, receiver) {
        if (property !== "exec") return Reflect.get(target, property, receiver) as unknown;
        return () => {
          throw new Error("disk I/O error");
        };
      },
    }) satisfies Sqlite;

    await expect(
      takeSnapshot(deps({ database: { ...database, sqlite } }), lock, "daily"),
    ).rejects.toThrow(/The snapshot failed: disk I\/O error/);

    expect(await backupsEntries()).toEqual([]);
    expect(await readdir(paths.snapshotWork)).toEqual([]);
  });

  it("removes the work copy and the incoming folder when copying it in fails", async () => {
    const name = snapshotName("manual", clock.now());
    // Runs the copy into the work folder, then takes its target's name in the incoming folder.
    const sqlite = new Proxy(database.sqlite, {
      get(target, property, receiver) {
        if (property !== "exec") return Reflect.get(target, property, receiver) as unknown;
        return (source: string) => {
          target.exec(source);
          writeFileSync(join(paths.backups, incomingSnapshotName(name), "nothomealone.sqlite"), "");
          return target;
        };
      },
    }) satisfies Sqlite;

    const attempt = takeSnapshot(deps({ database: { ...database, sqlite } }), lock, "manual");

    await expect(attempt).rejects.toMatchObject({ cause: { code: "EEXIST" } });
    expect(await readdir(paths.snapshotWork)).toEqual([]);
    expect(await backupsEntries()).toEqual([]);
  });
});

describe("listing snapshots", () => {
  it("answers nothing for a missing folder, and leaves out names it doesn't know", async () => {
    expect(await listSnapshots(join(dataDir, "missing"))).toEqual([]);
    await mkdir(join(paths.backups, incomingSnapshotName("daily-20261211T030000000Z")));
    await mkdir(join(paths.backups, "photos"));

    expect(await listSnapshots(paths.backups)).toEqual([]);
  });
});
