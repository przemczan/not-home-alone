import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import {
  cp,
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { join, relative } from "node:path";
import { Readable } from "node:stream";
import BetterSqlite3 from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createServerCommands, type ServerCommands } from "../../server-commands.ts";
import { FakeClock } from "../../test-support/fake-clock.ts";
import { FakePushSender } from "../../test-support/fake-push-sender.ts";
import { memoryFolder } from "../../test-support/memory-folder.ts";
import { readTar } from "../../test-support/read-tar.ts";
import { migrationsFolder, silentLogger } from "../../test-support/test-app.ts";
import { loadConfig } from "../config.ts";
import { migrate } from "../database/migrate.ts";
import { openDatabase, type Database, type Sqlite } from "../database/open.ts";
import { ensureInstanceFamily } from "../family.ts";
import { dataPaths, ensureDataFolders, type DataPaths } from "../paths.ts";
import { secretKeySource, type SecretKeySource } from "../secret-key.ts";
import type { FreeSpace } from "../storage/free-space.ts";
import { writeFilesFolderState } from "../storage/files-folder-state.ts";
import { LocalDiskFileStorage } from "../storage/local-disk-file-storage.ts";
import { writeArchive } from "./archive.ts";
import { DEFAULT_BACKUP_RETENTION } from "./backup-retention-store.ts";
import { BackupService } from "./backup-service.ts";
import type { Snapshot } from "./backup-types.ts";
import {
  RestoreRefusedError,
  restoreBackup,
  type RestoreDependencies,
  type RestoreResult,
} from "./restore.ts";

const KEY_A = Buffer.alloc(32, 1);
const KEY_B = Buffer.alloc(32, 2);
const GIB = 1024 * 1024 * 1024;
const ampleFreeSpace: FreeSpace = { availableBytes: () => Promise.resolve(1024 * GIB) };

let root: string;
let dataDir: string;
let paths: DataPaths;
let clock: FakeClock;
let database: Database;
let files: LocalDiskFileStorage;
let familyId: string;
let commands: ServerCommands;

beforeEach(async () => {
  // A restore syncs the disk dozens of times, so on a busy disk these tests would time out.
  root = await mkdtemp(join(memoryFolder(), "nothomealone-restore-"));
  dataDir = join(root, "data");
  paths = dataPaths(dataDir);
  ensureDataFolders(paths);
  await writeFile(join(dataDir, "secret.key"), KEY_A, { mode: 0o600 });
  clock = new FakeClock("2026-12-12T02:00:00.000Z");
  reopenData();
});

/** Opens the data as a command does: after a restore released it, the restored data. */
function reopenData(): void {
  database = openDatabase(paths.database);
  migrate(database, {
    migrationsFolder,
    backupsFolder: paths.backups,
    snapshotWorkFolder: paths.snapshotWork,
    logger: silentLogger,
  });
  files = new LocalDiskFileStorage({ database, paths, logger: silentLogger, clock });
  familyId = ensureInstanceFamily(database.db);
  commands = newCommands();
}

afterEach(async () => {
  await files.close();
  if (database.sqlite.open) database.sqlite.close();
  await rm(root, { recursive: true, force: true });
});

function newCommands(freeSpace: FreeSpace = ampleFreeSpace): ServerCommands {
  return createServerCommands({
    database,
    familyId,
    clock,
    origin: "http://localhost:8470",
    files,
    dataFolder: dataDir,
    paths,
    release: "0.0.0-test",
    freeSpace,
    secretKey: KEY_A,
    defaultLanguage: loadConfig({}).defaultLanguage,
    pushSender: new FakePushSender(),
    logger: silentLogger,
  });
}

/** Closes the storage and the database, as the command's `releaseData` does. */
async function releaseData(): Promise<void> {
  await files.close();
  database.sqlite.close();
}

function dataKeySource(): SecretKeySource {
  return secretKeySource({ environment: {}, dataDir });
}

function restore(source: string, keySource = dataKeySource()): Promise<RestoreResult> {
  clock.advance({ minutes: 1 });
  return commands.restore({
    source,
    workingFolder: root,
    paths,
    migrationsFolder,
    keySource,
    releaseData,
  });
}

/** The real data step with a real BackupService, for a test to replace one dependency. */
function restoreWith(overrides: Partial<RestoreDependencies>): Promise<RestoreResult> {
  clock.advance({ minutes: 1 });
  return restoreBackup({
    source: "",
    workingFolder: root,
    dataFolder: dataDir,
    paths,
    database,
    backups: backupService(),
    migrationsFolder,
    keySource: dataKeySource(),
    releaseData,
    freeSpace: ampleFreeSpace,
    clock,
    logger: silentLogger,
    ...overrides,
  });
}

function backupService(): BackupService {
  return new BackupService({
    database,
    files,
    paths,
    dataFolder: dataDir,
    secretKey: KEY_A,
    release: "0.0.0-test",
    freeSpaceWatch: { check: () => Promise.resolve() },
    delivery: { deliver: () => Promise.resolve() },
    clock,
    logger: silentLogger,
    holder: "test",
  });
}

async function storeFile(content: string): Promise<string> {
  const stored = await files.store(Readable.from([Buffer.from(content)]), {
    familyId,
    ownerMemberId: "member",
    name: `${content}.txt`,
    mediaType: "text/plain",
  });
  return stored.id;
}

function setFamilyName(name: string): void {
  database.sqlite.prepare("UPDATE families SET name = ?").run(name);
}

async function takeSnapshot(): Promise<Snapshot> {
  clock.advance({ minutes: 1 });
  return commands.backup("manual");
}

/** Every table's rows by table, read on a connection of its own. */
function databaseRows(file = paths.database): Map<string, unknown[]> {
  const sqlite = new BetterSqlite3(file, { readonly: true, fileMustExist: true });
  try {
    const tables = sqlite
      .prepare<[], { name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all();
    return new Map(
      tables.map(({ name }) => [name, sqlite.prepare(`SELECT * FROM "${name}" ORDER BY 1`).all()]),
    );
  } finally {
    sqlite.close();
  }
}

async function listTree(folder: string): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(folder, { withFileTypes: true, recursive: true })) {
    found.push(relative(folder, join(entry.parentPath, entry.name)));
  }
  return found.toSorted();
}

/**
 * The data folder as a restore must leave it when refused: every entry outside `backups/`, the
 * lock and the database's own files, with its mode and content, and the database's rows.
 */
async function fingerprint(): Promise<unknown> {
  const entries: string[] = [];
  for (const path of await listTree(dataDir)) {
    if (path === "backups" || path.startsWith("backups/") || path === "nothomealone.lock") continue;
    if (path.startsWith("db/")) continue;
    const full = join(dataDir, path);
    const stats = await stat(full);
    const content = stats.isFile()
      ? createHash("sha256")
          .update(await readFile(full))
          .digest("hex")
      : "folder";
    entries.push(`${path} ${(stats.mode & 0o777).toString(8)} ${content}`);
  }
  return { entries, rows: databaseRows() };
}

async function modeOf(path: string): Promise<number> {
  return (await stat(path)).mode & 0o777;
}

async function stagingIn(folder: string): Promise<string[]> {
  return (await readdir(folder)).filter((name) => name.startsWith(".restore-"));
}

async function stagingFolders(): Promise<string[]> {
  return stagingIn(dataDir);
}

async function preRestoreSnapshots(): Promise<string[]> {
  return (await readdir(paths.backups)).filter((name) => name.startsWith("pre-restore-"));
}

/** Writes an archive of the snapshot holding the key, as the daily copy does. */
async function archiveOf(snapshot: Snapshot, key: Uint8Array): Promise<string> {
  const folder = join(root, "target");
  await mkdir(folder, { recursive: true });
  const archive = await writeArchive(
    {
      targets: { check: () => Promise.resolve(undefined) },
      secretKey: key,
      release: "0.0.0-test",
      retention: () => DEFAULT_BACKUP_RETENTION,
      logger: silentLogger,
    },
    { folder, device: 1, changedAt: clock.now() },
    snapshot,
  );
  return archive.path;
}

/** A copy of the snapshot outside `backups/`, for a test to spoil. */
async function copyOf(snapshot: Snapshot): Promise<string> {
  const copy = join(root, "copies", snapshot.name);
  await cp(snapshot.path, copy, { recursive: true });
  return copy;
}

describe("restoring a snapshot", () => {
  let snapshot: Snapshot;
  let keptFiles: Map<string, string>;
  let deletedId: string;
  let addedId: string;
  let snapshotRows: unknown;

  beforeEach(async () => {
    setFamilyName("Before");
    const first = await storeFile("first");
    deletedId = await storeFile("second");
    keptFiles = new Map([
      [first, "first"],
      [deletedId, "second"],
    ]);
    snapshot = await takeSnapshot();
    snapshotRows = databaseRows(join(snapshot.path, "nothomealone.sqlite")).get("files");

    setFamilyName("After");
    addedId = await storeFile("third");
    files.deleteFile(familyId, deletedId);
    await files.unlinkPending();
    // A half-written upload, which belonged to the replaced data.
    await files.startIncoming();
  });

  async function expectSnapshotRestored(result: RestoreResult): Promise<void> {
    expect(result.restoredFrom).toBe(snapshot.path);
    expect(result.keyReplaced).toBe(false);
    expect(result.keyPending).toBe(false);
    // Checked before anything opens the restored database.
    expect(existsSync(`${paths.database}-wal`)).toBe(false);
    expect(existsSync(`${paths.database}-shm`)).toBe(false);

    const rows = databaseRows();
    expect(rows.get("families")).toMatchObject([{ name: "Before" }]);
    expect(rows.get("files")).toEqual(snapshotRows);
    expect((await readdir(paths.files)).toSorted()).toEqual([...keptFiles.keys()].toSorted());
    for (const [id, content] of keptFiles) {
      expect(await readFile(join(paths.files, id), "utf8")).toBe(content);
      expect(await modeOf(join(paths.files, id))).toBe(0o444);
    }
    expect(await readdir(paths.filesIncoming)).toEqual([]);

    expect(result.keptAs).toMatch(/\/backups\/pre-restore-\d{8}T\d{9}Z$/);
    const kept = databaseRows(join(result.keptAs, "nothomealone.sqlite"));
    expect(kept.get("families")).toMatchObject([{ name: "After" }]);
    const keptIds = await readdir(join(result.keptAs, "files"));
    expect(keptIds).toContain(addedId);
    expect(keptIds).not.toContain(deletedId);

    expect(await stagingFolders()).toEqual([]);
    expect(existsSync(paths.restoreMarker)).toBe(false);
    expect(existsSync(join(dataDir, "restored-secret.key"))).toBe(false);
    expect(await readFile(join(dataDir, "secret.key"))).toEqual(KEY_A);
  }

  it("restores it by its folder", async () => {
    await expectSnapshotRestored(await restore(snapshot.path));
  });

  it("restores it by its bare name, looked up under backups/", async () => {
    await expectSnapshotRestored(await restore(snapshot.name));
  });

  it("restores it by a path relative to the working folder", async () => {
    await expectSnapshotRestored(await restore(relative(root, snapshot.path)));
  });

  it("leaves no backup lock from the snapshot: a backup runs at once on the restored data", async () => {
    await restore(snapshot.path);
    reopenData();

    expect(databaseRows().get("backup_lock")).toEqual([]);
    await expect(takeSnapshot()).resolves.toMatchObject({ kind: "manual" });
  });

  it("runs again after an interrupted restore, and removes the marker", async () => {
    await writeFile(paths.restoreMarker, `${snapshot.path}\n`);
    await mkdir(join(dataDir, ".restore-20261212T010000000Z", "files"), { recursive: true });

    await expectSnapshotRestored(await restore(snapshot.path));
  });
});

it("drops the webhook events that waited in the backup, and keeps the finished ones", async () => {
  // The deliveries alone: no webhook or event rows for their keys to lead to.
  database.sqlite.pragma("foreign_keys = off");
  const add = database.sqlite.prepare(`INSERT INTO webhook_deliveries
    (id, family_id, outbox_id, webhook_id, state, tries, next_try_at, finished_at, created_at)
    VALUES (?, ?, ?, 'webhook', ?, 1, ?, ?, 0)`);
  add.run("waiting", familyId, "event-1", "waiting", 0, null);
  add.run("delivered", familyId, "event-2", "delivered", null, 0);
  const snapshot = await takeSnapshot();

  await restore(snapshot.path);

  expect(databaseRows().get("webhook_deliveries")).toMatchObject([{ id: "delivered" }]);
});

describe("restoring an archive", () => {
  let snapshot: Snapshot;
  let fileId: string;

  beforeEach(async () => {
    setFamilyName("Before");
    fileId = await storeFile("kept");
    snapshot = await takeSnapshot();
    setFamilyName("After");
    await storeFile("added");
  });

  it("puts back its data and replaces a differing key in the data folder, keeping the old one", async () => {
    const archive = await archiveOf(snapshot, KEY_B);
    // The archive alone is the source: the snapshot it was written from is gone.
    await rm(snapshot.path, { recursive: true, force: true });

    const result = await restore(archive);

    expect(result).toMatchObject({ restoredFrom: archive, keyReplaced: true, keyPending: false });
    expect(databaseRows().get("families")).toMatchObject([{ name: "Before" }]);
    expect(await readdir(paths.files)).toEqual([fileId]);
    expect(await modeOf(join(paths.files, fileId))).toBe(0o444);
    expect(await readFile(join(dataDir, "secret.key"))).toEqual(KEY_B);
    expect(await modeOf(join(dataDir, "secret.key"))).toBe(0o600);
    expect(await readFile(join(result.keptAs, "secret.key"))).toEqual(KEY_A);
    expect(await modeOf(join(result.keptAs, "secret.key"))).toBe(0o600);
    expect(await stagingFolders()).toEqual([]);
    expect(existsSync(paths.restoreMarker)).toBe(false);
  });

  it("is undone by restoring the pre-restore snapshot, which puts the old key back", async () => {
    const first = await restore(await archiveOf(snapshot, KEY_B));
    reopenData();

    const undone = await restore(first.keptAs);

    expect(undone).toMatchObject({ restoredFrom: first.keptAs, keyReplaced: true });
    expect(databaseRows().get("families")).toMatchObject([{ name: "After" }]);
    expect(await readFile(join(dataDir, "secret.key"))).toEqual(KEY_A);
    expect(await readFile(join(undone.keptAs, "secret.key"))).toEqual(KEY_B);
    expect(existsSync(first.keptAs)).toBe(true);
  });

  it("leaves the key as it is when the archive's is the same", async () => {
    const result = await restore(await archiveOf(snapshot, KEY_A));

    expect(result).toMatchObject({ keyReplaced: false, keyPending: false });
    expect(await readFile(join(dataDir, "secret.key"))).toEqual(KEY_A);
    expect(existsSync(join(result.keptAs, "secret.key"))).toBe(false);
  });

  describe("with the key given as a credential", () => {
    let credential: string;
    let keySource: SecretKeySource;

    beforeEach(async () => {
      const credentials = join(root, "credentials");
      await mkdir(credentials);
      credential = join(credentials, "secret.key");
      await writeFile(credential, KEY_A, { mode: 0o400 });
      keySource = secretKeySource({
        environment: { CREDENTIALS_DIRECTORY: credentials },
        dataDir,
      });
    });

    it("writes a differing key as restored-secret.key and leaves the credential alone", async () => {
      const result = await restore(await archiveOf(snapshot, KEY_B), keySource);

      expect(result).toMatchObject({ keyReplaced: false, keyPending: true });
      const pending = join(dataDir, "restored-secret.key");
      expect(await readFile(pending)).toEqual(KEY_B);
      expect(await modeOf(pending)).toBe(0o600);
      expect(await readFile(credential)).toEqual(KEY_A);
      expect(await readFile(join(result.keptAs, "secret.key"))).toEqual(KEY_A);
    });

    it("undoes the restore, old key included, from the pre-restore snapshot", async () => {
      const restored = await restore(await archiveOf(snapshot, KEY_B), keySource);
      // The root step, or the admin, puts the pending key over the credential.
      await rm(credential, { force: true });
      await rename(join(dataDir, "restored-secret.key"), credential);
      reopenData();

      const undone = await restore(restored.keptAs, keySource);

      expect(undone).toMatchObject({ keyReplaced: false, keyPending: true });
      expect(databaseRows().get("families")).toMatchObject([{ name: "After" }]);
      expect(await readFile(join(dataDir, "restored-secret.key"))).toEqual(KEY_A);
      expect(await readFile(join(undone.keptAs, "secret.key"))).toEqual(KEY_B);
    });

    it("writes nothing for the same key, and removes a key an earlier restore left pending", async () => {
      await writeFile(join(dataDir, "restored-secret.key"), KEY_B, { mode: 0o600 });

      const result = await restore(await archiveOf(snapshot, KEY_A), keySource);

      expect(result).toMatchObject({ keyReplaced: false, keyPending: false });
      expect(existsSync(join(dataDir, "restored-secret.key"))).toBe(false);
      expect(await readFile(credential)).toEqual(KEY_A);
    });
  });
});

describe("restoring with the files in a files folder other than the data folder", () => {
  let filesRoot: string;
  let state: string;
  let snapshot: Snapshot;
  let keptId: string;

  beforeEach(async () => {
    await releaseData();
    filesRoot = join(root, "photos", "nothomealone");
    await mkdir(filesRoot, { recursive: true });
    paths = dataPaths(dataDir, filesRoot);
    writeFilesFolderState(paths.filesFolderState, {
      inUse: filesRoot,
      wanted: null,
      leftover: null,
    });
    state = await readFile(paths.filesFolderState, "utf8");
    ensureDataFolders(paths);
    reopenData();

    setFamilyName("Before");
    keptId = await storeFile("kept");
    snapshot = await takeSnapshot();
    setFamilyName("After");
    await storeFile("added");
  });

  async function expectRestoredIntoFilesFolder(result: RestoreResult): Promise<void> {
    expect(databaseRows().get("families")).toMatchObject([{ name: "Before" }]);
    expect(await readdir(join(filesRoot, "files"))).toEqual([keptId]);
    expect(await readFile(join(filesRoot, "files", keptId), "utf8")).toBe("kept");
    expect(await modeOf(join(filesRoot, "files", keptId))).toBe(0o444);
    expect(await readdir(join(dataDir, "files"))).toEqual([]);
    expect(result.keptAs.startsWith(join(filesRoot, "backups", "pre-restore-"))).toBe(true);
    expect(await readFile(paths.filesFolderState, "utf8")).toBe(state);
    expect(await stagingIn(dataDir)).toEqual([]);
    expect(await stagingIn(filesRoot)).toEqual([]);
    expect(existsSync(paths.restoreMarker)).toBe(false);
  }

  it("restores a snapshot by its bare name, its files into the files folder", async () => {
    await expectRestoredIntoFilesFolder(await restore(snapshot.name));
  });

  it("restores an archive, its files into the files folder", async () => {
    const archive = await archiveOf(snapshot, KEY_A);
    await rm(snapshot.path, { recursive: true, force: true });

    await expectRestoredIntoFilesFolder(await restore(archive));
  });

  it("stages the files beside the files folder's files/ and the database in the data folder", async () => {
    const service = backupService();
    const staged: string[] = [];
    const result = await restoreWith({
      source: snapshot.path,
      backups: {
        // The current data is kept once the staging is whole.
        takeSnapshot: async (kind, options) => {
          for (const folder of [dataDir, filesRoot]) {
            for (const name of await stagingIn(folder)) {
              const tree = await listTree(join(folder, name));
              staged.push(...tree.map((path) => `${relative(root, folder)}: ${path}`));
            }
          }
          return service.takeSnapshot(kind, options);
        },
      },
    });

    expect(staged.toSorted()).toEqual(
      [
        "data: nothomealone.sqlite",
        "photos/nothomealone: files",
        `photos/nothomealone: files/${keptId}`,
      ].toSorted(),
    );
    await expectRestoredIntoFilesFolder(result);
  });

  it("removes a dead restore's staging folders from both folders", async () => {
    await mkdir(join(dataDir, ".restore-20261212T010000000Z"));
    await mkdir(join(filesRoot, ".restore-20261212T010000000Z", "files"), { recursive: true });

    await expectRestoredIntoFilesFolder(await restore(snapshot.path));
  });

  it("leaves no staging folder in either when refused", async () => {
    const copy = await copyOf(snapshot);
    await writeFile(join(copy, "files", "not-a-file-id"), "x");

    await expect(restore(copy)).rejects.toThrow(/isn't a stored file/);
    expect(await stagingIn(dataDir)).toEqual([]);
    expect(await stagingIn(filesRoot)).toEqual([]);
    expect(await readdir(join(filesRoot, "files"))).toHaveLength(2);
  });
});

describe("restoring the oldest snapshot kept", () => {
  /** Fewer snapshots than the defaults keep, to fill the pools quickly. */
  const KEPT = 2;

  function serviceKeepingFew(): BackupService {
    const service = backupService();
    service.changeRetention(
      { ...DEFAULT_BACKUP_RETENTION, dailyAndManual: KEPT, preRestore: KEPT },
      "member",
    );
    return service;
  }

  it("restores a daily, and the pre-restore snapshot prunes none of them", async () => {
    const service = serviceKeepingFew();
    const dailies: Snapshot[] = [];
    for (let day = 0; day < KEPT; day += 1) {
      setFamilyName(`Day ${String(day)}`);
      dailies.push(await service.takeSnapshot("daily"));
      clock.advance({ days: 1 });
    }
    const oldest = dailies[0];
    if (oldest === undefined) throw new Error("no daily");

    const result = await restore(oldest.name);

    expect(result.restoredFrom).toBe(oldest.path);
    expect(databaseRows().get("families")).toMatchObject([{ name: "Day 0" }]);
    const names = await readdir(paths.backups);
    for (const daily of dailies) expect(names).toContain(daily.name);
    expect(await preRestoreSnapshots()).toHaveLength(1);
  });

  it("restores a pre-restore snapshot, which stays", async () => {
    const service = serviceKeepingFew();
    const kept: Snapshot[] = [];
    for (let run = 0; run < KEPT; run += 1) {
      setFamilyName(`Run ${String(run)}`);
      kept.push(await service.takeSnapshot("pre-restore"));
      clock.advance({ days: 1 });
    }
    const oldest = kept[0];
    if (oldest === undefined) throw new Error("no pre-restore snapshot");

    const result = await restore(oldest.name);

    expect(databaseRows().get("families")).toMatchObject([{ name: "Run 0" }]);
    expect(existsSync(result.restoredFrom)).toBe(true);
  });
});

describe("a refused restore", () => {
  let snapshot: Snapshot;
  let before: unknown;

  beforeEach(async () => {
    setFamilyName("Before");
    await storeFile("kept");
    snapshot = await takeSnapshot();
    setFamilyName("Current");
    await storeFile("current");
    before = await fingerprint();
  });

  async function expectRefusedUnchanged(
    restoring: Promise<RestoreResult>,
    message: RegExp,
  ): Promise<void> {
    await expect(restoring).rejects.toThrow(RestoreRefusedError);
    await expect(restoring).rejects.toThrow(message);
    expect(await fingerprint()).toEqual(before);
    expect(await stagingFolders()).toEqual([]);
    expect(existsSync(paths.restoreMarker)).toBe(false);
  }

  it("refuses a database a newer release migrated", async () => {
    const copy = await copyOf(snapshot);
    const sqlite = new BetterSqlite3(join(copy, "nothomealone.sqlite"));
    sqlite
      .prepare("INSERT INTO schema_migrations (tag, applied_at) VALUES (?, ?)")
      .run("9999_from_the_future", 0);
    sqlite.close();

    await expectRefusedUnchanged(restore(copy), /newer release.*9999_from_the_future/);
    expect(await preRestoreSnapshots()).toEqual([]);
  });

  it("refuses a damaged database", async () => {
    const copy = await copyOf(snapshot);
    const file = await open(join(copy, "nothomealone.sqlite"), "r+");
    const { size } = await file.stat();
    // Every page but the first, the header, is overwritten.
    await file.write(Buffer.alloc(size - 4096, 0xa5), 0, size - 4096, 4096);
    await file.close();

    await expectRefusedUnchanged(restore(copy), /damaged/);
  });

  it("refuses a snapshot whose files/ holds a name that isn't a stored file's", async () => {
    const copy = await copyOf(snapshot);
    await writeFile(join(copy, "files", "not-a-file-id"), "x");

    await expectRefusedUnchanged(restore(copy), /isn't a stored file/);
  });

  it("refuses an archive with an entry a backup doesn't hold", async () => {
    const archive = await archiveOf(snapshot, KEY_A);
    // Renames the archive's first file entry to an unsafe name, fixing the header's checksum.
    const bytes = await readFile(archive);
    const at = bytes.indexOf("files/");
    const name = Buffer.from("files/../../../evil\0");
    name.copy(bytes, at);
    bytes.fill(0x20, at - (at % 512) + 148, at - (at % 512) + 156);
    let sum = 0;
    for (let index = at - (at % 512); index < at - (at % 512) + 512; index += 1) {
      sum += bytes[index] ?? 0;
    }
    Buffer.from(`${sum.toString(8).padStart(6, "0")}\0 `).copy(bytes, at - (at % 512) + 148);
    await writeFile(archive, bytes);

    await expectRefusedUnchanged(restore(archive), /files\/\.\.\/\.\.\/\.\.\/evil/);
  });

  it("refuses a source that doesn't exist", async () => {
    await expectRefusedUnchanged(restore("daily-20261212T020000000Z"), /doesn't exist/);
  });

  it("refuses when the data volume hasn't the free space", async () => {
    commands = newCommands({ availableBytes: () => Promise.resolve(1024) });

    await expectRefusedUnchanged(restore(snapshot.path), /enough free space/);
  });

  it("refuses when the current data can't be kept as a snapshot", async () => {
    await expectRefusedUnchanged(
      restoreWith({
        source: snapshot.path,
        backups: { takeSnapshot: () => Promise.reject(new Error("the disk is on fire")) },
      }),
      /couldn't be kept as a snapshot.*the disk is on fire/,
    );
  });

  it("refuses when the current database is damaged", async () => {
    const sqlite = new Proxy(database.sqlite, {
      get(target, property, receiver) {
        if (property !== "pragma") return Reflect.get(target, property, receiver) as unknown;
        return () => "row 3 missing from index";
      },
    }) satisfies Sqlite;
    const damaged: Database = { ...database, sqlite };

    await expectRefusedUnchanged(
      restoreWith({ source: snapshot.path, database: damaged }),
      /current database .* is damaged \(row 3 missing from index\)/,
    );
    expect(await preRestoreSnapshots()).toEqual([]);
  });
});

describe("the map file", () => {
  it("is left out of snapshots and archives, and a restore leaves it as it is", async () => {
    // docs/location/decisions/0005-maps-and-place-names.md: public data, downloaded again at will.
    const mapFile = join(paths.maps, "map-3f2c8a5e-8d1b-4b7a-9c1e-2a4f6b8d0e12.pmtiles");
    await mkdir(paths.maps, { recursive: true });
    await writeFile(join(paths.maps, "map.json"), "{}");
    await writeFile(mapFile, "tiles of the map file");
    const snapshot = await takeSnapshot();

    expect(await listTree(snapshot.path)).toEqual(["files", "nothomealone.sqlite"]);
    const archive = await archiveOf(snapshot, KEY_A);
    const names = readTar(await readFile(archive)).entries.map((entry) => entry.name);
    expect(names.filter((name) => name.includes("map"))).toEqual([]);

    await writeFile(mapFile, "tiles of a newer map file");
    const result = await restore(archive);

    expect(await readFile(mapFile, "utf8")).toBe("tiles of a newer map file");
    expect(await readFile(join(paths.maps, "map.json"), "utf8")).toBe("{}");
    expect((await listTree(result.keptAs)).filter((path) => path.includes("map"))).toEqual([]);
  });
});
