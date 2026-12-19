import { chmod, link, mkdir, open, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import type { Clock } from "../clock.ts";
import type { Database, Sqlite } from "../database/open.ts";
import type { Logger } from "../logger.ts";
import type { DataPaths } from "../paths.ts";
import type { FileStorage, SnapshotHold } from "../storage/file-storage.ts";
import type { BackupLock } from "./backup-lock.ts";
import { SnapshotFailedError, type Snapshot } from "./backup-types.ts";
import {
  INCOMING_PREFIX,
  incomingSnapshotName,
  parseSnapshotName,
  PRIVATE_FILE_MODE,
  PRIVATE_FOLDER_MODE,
  snapshotDatabasePath,
  snapshotFilesPath,
  snapshotName,
  type SnapshotKind,
} from "./layout.ts";
import { pruneSnapshots } from "./retention.ts";

export interface SnapshotDependencies {
  readonly database: Database;
  readonly files: Pick<FileStorage, "takeSnapshotHold">;
  readonly paths: Pick<DataPaths, "backups" | "files">;
  readonly clock: Clock;
  readonly logger: Logger;
}

export interface SnapshotOptions {
  /** Snapshot names the pruning after it leaves alone, such as the one a restore is restoring. */
  readonly keep?: readonly string[];
}

/**
 * Takes a snapshot (docs/installation/updates-and-backups.md#backups): a `VACUUM INTO` copy of the
 * database and hard links of the stored files, built in `.incoming-<name>/` and renamed once
 * whole, then prunes the older snapshots. The map file in `<data>/maps/` is left out by design
 * (docs/location/decisions/0005-maps-and-place-names.md). The caller has taken `lock` in phase `snapshot`, which
 * holds the unlinks of other processes; the port's hold holds this one's
 * (docs/architecture/decisions/0017-write-once-storage-port.md). Answers with the lock in phase
 * `copy`. Throws {@link SnapshotFailedError}, leaving no incoming folder, the lock still in
 * phase `snapshot`.
 */
export async function takeSnapshot(
  deps: SnapshotDependencies,
  lock: Pick<BackupLock, "setPhase">,
  kind: SnapshotKind,
  options: SnapshotOptions = {},
): Promise<Snapshot> {
  const takenAt = deps.clock.now();
  const name = snapshotName(kind, takenAt);
  const path = join(deps.paths.backups, name);
  const incoming = join(deps.paths.backups, incomingSnapshotName(name));
  let hold: SnapshotHold | undefined;
  let renamed = false;
  let bytes: number;
  try {
    await removeIncomingFolders(deps.paths.backups);
    hold = deps.files.takeSnapshotHold();
    bytes = await buildSnapshot(deps, incoming);
    await rename(incoming, path);
    renamed = true;
    await syncFolder(deps.paths.backups);
    // Before the hold is released: its release runs the unlinks held so far, which must find
    // the snapshot phase over, or they would wait for the next deletion.
    lock.setPhase("copy");
  } catch (error) {
    await rm(renamed ? path : incoming, { recursive: true, force: true }).catch(
      (removeError: unknown) => {
        deps.logger.warn({ err: removeError, snapshot: name }, "A failed snapshot stayed");
      },
    );
    deps.logger.error({ err: error, kind }, "A snapshot failed");
    throw new SnapshotFailedError({ cause: error });
  } finally {
    hold?.release();
  }
  const snapshot: Snapshot = { name, kind, takenAt, path, bytes };
  deps.logger.info({ snapshot: name, kind, bytes }, "Took a snapshot");
  await prune(deps, options.keep ?? []);
  return snapshot;
}

/** The snapshots in the backups folder, newest first; any other name is left out. */
export async function listSnapshots(backupsFolder: string): Promise<readonly Snapshot[]> {
  let names: string[];
  try {
    names = await readdir(backupsFolder);
  } catch (error) {
    if (isNotFound(error)) return [];
    throw error;
  }
  const snapshots: Snapshot[] = [];
  for (const name of names) {
    const parsed = parseSnapshotName(name);
    if (parsed === undefined) continue;
    const path = join(backupsFolder, name);
    const bytes = await snapshotBytes(path);
    // Pruned since the folder was read.
    if (bytes !== undefined) snapshots.push({ name, ...parsed, path, bytes });
  }
  return snapshots.toSorted((a, b) => b.takenAt.getTime() - a.takenAt.getTime());
}

/** Incoming folders left at the start are a dead run's: no two snapshots run at once. */
async function removeIncomingFolders(backupsFolder: string): Promise<void> {
  const stale = (await readdir(backupsFolder)).filter((name) => name.startsWith(INCOMING_PREFIX));
  for (const name of stale) await rm(join(backupsFolder, name), { recursive: true, force: true });
}

/**
 * Copies the database, then links the stored files: every file the copy names had its row when
 * it was taken, so it is still in `files/` while the hold keeps unlinks waiting. Answers the bytes.
 */
async function buildSnapshot(deps: SnapshotDependencies, folder: string): Promise<number> {
  await makePrivateFolder(folder);
  const databaseFile = snapshotDatabasePath(folder);
  const databaseBytes = await copyDatabase(deps.database.sqlite, databaseFile);
  const filesFolder = snapshotFilesPath(folder);
  await makePrivateFolder(filesFolder);
  const filesBytes = await linkFiles(deps.paths.files, filesFolder);
  await syncFolder(filesFolder);
  await syncFolder(folder);
  return databaseBytes + filesBytes;
}

/** Copies the database consistently, as the pre-migration snapshot does; answers its size. */
async function copyDatabase(sqlite: Sqlite, file: string): Promise<number> {
  // Created empty and private first (failing if it exists), so the copy is never readable by others.
  const created = await open(file, "wx", PRIVATE_FILE_MODE);
  await created.close();
  await chmod(file, PRIVATE_FILE_MODE);
  sqlite.exec(`VACUUM INTO '${file.replaceAll("'", "''")}'`);
  const copy = await open(file, "r");
  try {
    await copy.sync();
    return (await copy.stat()).size;
  } finally {
    await copy.close();
  }
}

/** Hard-links every stored file into the snapshot; answers their bytes. */
async function linkFiles(storeFolder: string, snapshotFolder: string): Promise<number> {
  let bytes = 0;
  for (const entry of await readdir(storeFolder, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const linked = join(snapshotFolder, entry.name);
    try {
      await link(join(storeFolder, entry.name), linked);
    } catch (error) {
      // Unlinked by a pass that was already unlinking when the hold was taken: its row was
      // deleted before that pass began, so before the copy, which doesn't name it.
      if (isNotFound(error)) continue;
      throw error;
    }
    bytes += (await stat(linked)).size;
  }
  return bytes;
}

async function prune(deps: SnapshotDependencies, keep: readonly string[]): Promise<void> {
  try {
    const removed = await pruneSnapshots(deps.paths.backups, keep);
    if (removed.length > 0) deps.logger.info({ removed }, "Removed older snapshots");
  } catch (error) {
    // The snapshot is whole; the next run prunes again.
    deps.logger.warn({ err: error }, "Older snapshots could not be removed");
  }
}

/** The database copy's size plus its files'; undefined when the snapshot is gone. */
async function snapshotBytes(path: string): Promise<number | undefined> {
  try {
    let bytes = (await stat(snapshotDatabasePath(path))).size;
    const filesFolder = snapshotFilesPath(path);
    for (const name of await readdir(filesFolder)) {
      bytes += (await stat(join(filesFolder, name))).size;
    }
    return bytes;
  } catch (error) {
    if (isNotFound(error)) return undefined;
    throw error;
  }
}

async function makePrivateFolder(folder: string): Promise<void> {
  await mkdir(folder, { mode: PRIVATE_FOLDER_MODE });
  // mkdir's mode goes through the umask; the chmod sets it exactly.
  await chmod(folder, PRIVATE_FOLDER_MODE);
}

/** Makes the entries created or renamed in the folder survive a power loss. */
async function syncFolder(folder: string): Promise<void> {
  const handle = await open(folder, "r");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
