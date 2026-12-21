import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { text } from "node:stream/consumers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { silentLogger, migrationsFolder } from "../../test-support/test-app.ts";
import { BackupLock } from "../backups/backup-lock.ts";
import { systemClock } from "../clock.ts";
import { migrate } from "../database/migrate.ts";
import { openDatabase, type Database } from "../database/open.ts";
import { ensureInstanceFamily } from "../family.ts";
import { dataPaths, ensureDataFolders, type DataPaths } from "../paths.ts";
import {
  IncomingFileNotFoundError,
  IncomingOffsetMismatchError,
  type NewFileDetails,
} from "./file-storage.ts";
import {
  LocalDiskFileStorage,
  type LocalDiskFileStorageOptions,
} from "./local-disk-file-storage.ts";

let paths: DataPaths;
let dataDir: string;
const opened: { database: Database; files: LocalDiskFileStorage }[] = [];

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "nothomealone-storage-"));
  paths = dataPaths(dataDir);
  ensureDataFolders(paths);
});

afterEach(async () => {
  for (const { database, files } of opened.splice(0)) {
    await files.close();
    database.sqlite.close();
  }
  await rm(dataDir, { recursive: true, force: true });
});

/** The storage on the test's data folder, with its file database migrated. */
function openStorage(options: Pick<LocalDiskFileStorageOptions, "afterRename"> = {}): {
  database: Database;
  files: LocalDiskFileStorage;
  familyId: string;
} {
  const database = openDatabase(paths.database);
  migrate(database, {
    migrationsFolder,
    backupsFolder: paths.backups,
    snapshotWorkFolder: paths.snapshotWork,
    logger: silentLogger,
  });
  const files = new LocalDiskFileStorage({ database, paths, logger: silentLogger, ...options });
  opened.push({ database, files });
  return { database, files, familyId: ensureInstanceFamily(database.db) };
}

function detailsFor(familyId: string): NewFileDetails {
  return { familyId, ownerMemberId: randomUUID(), name: "receipt.txt", mediaType: "text/plain" };
}

function bytes(content: string): Readable {
  return Readable.from([Buffer.from(content)]);
}

/** Yields one chunk, then fails as a dropped connection does. */
async function* droppedAfterFirstChunk(): AsyncGenerator<Buffer> {
  yield Buffer.from("milk, ");
  // Lets the write stream write the first chunk before the source fails.
  await new Promise((resolve) => setTimeout(resolve, 20));
  throw new Error("connection dropped");
}

function rowCount(database: Database, table: "files" | "file_deletions"): number {
  return (
    database.sqlite.prepare<[], { count: number }>(`SELECT count(*) AS count FROM ${table}`).get()
      ?.count ?? 0
  );
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

describe("storing a file", () => {
  it("writes it once: read-only in files/, its row with the size on disk, nothing left incoming", async () => {
    const { database, files, familyId } = openStorage();

    const stored = await files.store(bytes("milk, eggs"), detailsFor(familyId));

    const onDisk = await stat(join(paths.files, stored.id));
    expect(onDisk.mode & 0o777).toBe(0o444);
    expect(stored.size).toBe(10);
    expect(files.getFile(familyId, stored.id)).toEqual(stored);
    expect(rowCount(database, "files")).toBe(1);
    expect(await readdir(paths.filesIncoming)).toEqual([]);
  });

  it("appends at offsets across separate calls and refuses a wrong offset", async () => {
    const { files, familyId } = openStorage();
    const incomingId = await files.startIncoming();

    expect(await files.incomingSize(incomingId)).toBe(0);
    expect(await files.appendIncoming(incomingId, bytes("milk, "), 0)).toBe(6);
    await expect(files.appendIncoming(incomingId, bytes("bread"), 4)).rejects.toBeInstanceOf(
      IncomingOffsetMismatchError,
    );
    expect(await files.appendIncoming(incomingId, bytes("eggs"), 6)).toBe(10);
    const stored = await files.commitIncoming(incomingId, detailsFor(familyId));

    expect(await readFile(join(paths.files, stored.id), "utf8")).toBe("milk, eggs");
    expect(await files.incomingSize(incomingId)).toBeUndefined();
  });

  it("keeps the bytes already written when the source fails, so an upload resumes after them", async () => {
    const { files } = openStorage();
    const incomingId = await files.startIncoming();

    await expect(
      files.appendIncoming(incomingId, Readable.from(droppedAfterFirstChunk()), 0),
    ).rejects.toThrow("connection dropped");

    expect(await files.incomingSize(incomingId)).toBe(6);
    expect(await files.appendIncoming(incomingId, bytes("eggs"), 6)).toBe(10);
  });

  it("refuses an incoming id that isn't one, or is gone", async () => {
    const { files, familyId } = openStorage();
    const incomingId = await files.startIncoming();
    await files.discardIncoming(incomingId);

    await expect(files.appendIncoming("../db", bytes("x"), 0)).rejects.toBeInstanceOf(
      IncomingFileNotFoundError,
    );
    await expect(files.commitIncoming(incomingId, detailsFor(familyId))).rejects.toBeInstanceOf(
      IncomingFileNotFoundError,
    );
    expect(await files.incomingSize("../db/nothomealone.sqlite")).toBeUndefined();
  });

  it("leaves no file when its row can't be inserted", async () => {
    const { database, files } = openStorage();

    await expect(files.store(bytes("milk"), detailsFor(randomUUID()))).rejects.toThrow(
      /FOREIGN KEY/,
    );

    expect(await readdir(paths.files)).toEqual([]);
    expect(await readdir(paths.filesIncoming)).toEqual([]);
    expect(rowCount(database, "files")).toBe(0);
  });
});

describe("reading a file", () => {
  it("reads it whole or by an inclusive byte range, for its own family only", async () => {
    const { files, familyId } = openStorage();
    const stored = await files.store(bytes("milk, eggs"), detailsFor(familyId));

    const whole = await files.openRead(familyId, stored.id);
    const range = await files.openRead(familyId, stored.id, { start: 6, end: 8 });

    expect(whole && (await text(whole))).toBe("milk, eggs");
    expect(range && (await text(range))).toBe("egg");
    expect(files.getFile(randomUUID(), stored.id)).toBeUndefined();
    expect(await files.openRead(randomUUID(), stored.id)).toBeUndefined();
    expect(await files.openRead(familyId, randomUUID())).toBeUndefined();
    await expect(files.openRead(familyId, stored.id, { start: 8, end: 6 })).rejects.toThrow(
      RangeError,
    );
  });
});

describe("deleting a file", () => {
  it("removes its row with a pending deletion, then unlinks it", async () => {
    const { database, files, familyId } = openStorage();
    const stored = await files.store(bytes("milk"), detailsFor(familyId));

    expect(files.deleteFile(randomUUID(), stored.id)).toBe(false);
    expect(files.deleteFile(familyId, stored.id)).toBe(true);
    expect(files.getFile(familyId, stored.id)).toBeUndefined();
    expect(rowCount(database, "files")).toBe(0);
    await files.unlinkPending();

    expect(await exists(join(paths.files, stored.id))).toBe(false);
    expect(rowCount(database, "file_deletions")).toBe(0);
  });

  it("counts a file already gone as unlinked", async () => {
    const { database, files, familyId } = openStorage();
    const stored = await files.store(bytes("milk"), detailsFor(familyId));
    await rm(join(paths.files, stored.id));

    files.deleteFile(familyId, stored.id);
    await files.unlinkPending();

    expect(rowCount(database, "file_deletions")).toBe(0);
  });

  it("records deletions in the caller's transaction, unlinked once asked after the commit", async () => {
    const { database, files, familyId } = openStorage();
    const first = await files.store(bytes("milk"), detailsFor(familyId));
    const second = await files.store(bytes("eggs"), detailsFor(familyId));

    expect(() =>
      database.db.transaction((tx) => {
        files.recordDeletions(tx, familyId, [first.id, second.id]);
        throw new Error("The handler failed");
      }),
    ).toThrow(/handler failed/);
    expect(rowCount(database, "files")).toBe(2);
    expect(rowCount(database, "file_deletions")).toBe(0);

    database.db.transaction((tx) => {
      files.recordDeletions(tx, familyId, [first.id, second.id]);
    });
    expect(rowCount(database, "file_deletions")).toBe(2);
    await files.unlinkPending();

    expect(await readdir(paths.files)).toEqual([]);
    expect(rowCount(database, "file_deletions")).toBe(0);
  });
});

describe("the snapshot hold", () => {
  it("keeps pending files until the last hold is released, counting each release once", async () => {
    const { database, files, familyId } = openStorage();
    const stored = await files.store(bytes("milk"), detailsFor(familyId));
    const filePath = join(paths.files, stored.id);
    const first = files.takeSnapshotHold();
    const second = files.takeSnapshotHold();

    files.deleteFile(familyId, stored.id);
    await files.unlinkPending();
    expect(await exists(filePath)).toBe(true);
    expect(rowCount(database, "file_deletions")).toBe(1);

    first.release();
    first.release();
    await files.unlinkPending();
    expect(await exists(filePath)).toBe(true);

    second.release();
    await vi.waitFor(async () => {
      expect(await exists(filePath)).toBe(false);
    });
    await files.unlinkPending();
    expect(rowCount(database, "file_deletions")).toBe(0);

    // The double release above left the count at zero, not below: a new hold still holds.
    const third = files.takeSnapshotHold();
    const next = await files.store(bytes("eggs"), detailsFor(familyId));
    files.deleteFile(familyId, next.id);
    await files.unlinkPending();
    expect(await exists(join(paths.files, next.id))).toBe(true);
    third.release();
    await vi.waitFor(async () => {
      expect(await exists(join(paths.files, next.id))).toBe(false);
    });
  });
});

describe("the backup lock", () => {
  it("keeps pending files while another process's backup is in phase snapshot, not in phase copy", async () => {
    const { database, files, familyId } = openStorage();
    const stored = await files.store(bytes("milk"), detailsFor(familyId));
    const filePath = join(paths.files, stored.id);
    const lock = BackupLock.take({
      database,
      clock: systemClock,
      holder: "command",
      phase: "snapshot",
    });

    try {
      files.deleteFile(familyId, stored.id);
      await files.unlinkPending();
      expect(await exists(filePath)).toBe(true);
      expect(rowCount(database, "file_deletions")).toBe(1);

      lock.setPhase("copy");
      await files.unlinkPending();
      expect(await exists(filePath)).toBe(false);

      lock.setPhase("snapshot");
      const next = await files.store(bytes("eggs"), detailsFor(familyId));
      files.deleteFile(familyId, next.id);
      await files.unlinkPending();
      expect(await exists(join(paths.files, next.id))).toBe(true);

      lock.release();
      await files.unlinkPending();
      expect(await exists(join(paths.files, next.id))).toBe(false);
      expect(rowCount(database, "file_deletions")).toBe(0);
    } finally {
      lock.release();
    }
  });
});

describe("the start sweep", () => {
  it("removes a file renamed into files/ whose row a crash kept from being committed", async () => {
    let renamed: string | undefined;
    const crashing = openStorage({
      afterRename: async (fileId) => {
        renamed = fileId;
        // Never settles, as the process died here.
        await new Promise(() => undefined);
      },
    });
    void crashing.files.store(bytes("milk"), detailsFor(crashing.familyId));
    await vi.waitFor(() => {
      expect(renamed).toBeDefined();
    });
    const orphanPath = join(paths.files, renamed ?? "");
    expect(await exists(orphanPath)).toBe(true);
    const crashed = opened.splice(0);
    for (const { database } of crashed) database.sqlite.close();

    const { database, files } = openStorage();
    const result = await files.startSweep();

    expect(result.orphansRemoved).toBe(1);
    expect(await exists(orphanPath)).toBe(false);
    expect(rowCount(database, "files")).toBe(0);
  });

  it("clears files-incoming/, unlinks pending deletions and removes files with no row, keeping the rest", async () => {
    const { files, familyId } = openStorage();
    const kept = await files.store(bytes("milk"), detailsFor(familyId));
    const deleted = await files.store(bytes("eggs"), detailsFor(familyId));
    const hold = files.takeSnapshotHold();
    files.deleteFile(familyId, deleted.id);
    await files.close();
    hold.release();
    await writeFile(join(paths.filesIncoming, randomUUID()), "half an upload");
    const orphan = join(paths.files, randomUUID());
    await writeFile(orphan, "left behind");

    const reopened = openStorage();
    const result = await reopened.files.startSweep();

    expect(result).toEqual({ incomingCleared: 1, pendingUnlinked: 1, orphansRemoved: 1 });
    expect(await readdir(paths.filesIncoming)).toEqual([]);
    expect(await readdir(paths.files)).toEqual([kept.id]);
    expect(reopened.files.getFile(familyId, kept.id)).toEqual(kept);
  });
});
