import {
  chmod,
  link,
  mkdir,
  open,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  statfs,
} from "node:fs/promises";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import BetterSqlite3 from "better-sqlite3";
import type { Clock } from "../clock.ts";
import {
  appliedMigrationTags,
  migrationTags,
  unknownMigrationTags,
} from "../database/migration-tags.ts";
import type { Database } from "../database/open.ts";
import type { Logger } from "../logger.ts";
import type { DataPaths } from "../paths.ts";
import { removeRestoreMarker, writeRestoreMarker } from "../restore-marker.ts";
import { readSecretKey, SECRET_KEY_BYTES, type SecretKeySource } from "../secret-key.ts";
import { copyFileWhole } from "../storage/copy-file-whole.ts";
import type { FreeSpace } from "../storage/free-space.ts";
import { STORED_FILE_ID_PATTERN } from "../storage/local-disk-file-storage.ts";
import type { BackupService } from "./backup-service.ts";
import type { Snapshot } from "./backup-types.ts";
import {
  ARCHIVE_SECRET_KEY,
  fileTimestamp,
  parseSnapshotName,
  PRIVATE_FILE_MODE,
  PRIVATE_FOLDER_MODE,
  RESTORE_STAGING_PREFIX,
  RESTORED_SECRET_KEY,
  SNAPSHOT_DATABASE,
  SNAPSHOT_FILES,
  snapshotDatabasePath,
  snapshotFilesPath,
} from "./layout.ts";
import { ArchiveRefusedError, readBackupArchive, type ArchiveEntry } from "./tar-reader.ts";

/** Stored files are read-only (docs/architecture/decisions/0017-write-once-storage-port.md). */
const STORED_FILE_MODE = 0o444;
/** Room asked for beyond what the restore writes, so a nearly full volume is refused up front. */
const FREE_SPACE_MARGIN_BYTES = 64 * 1024 * 1024;
/** Where the replaced `files/` waits inside the staging folder until it is removed with it. */
const REPLACED_FILES = "replaced-files";
const MEGABYTE = 1024 * 1024;

/** The restore can't run; nothing in the data folder was changed and no staging folder is left. */
export class RestoreRefusedError extends Error {
  override readonly name = "RestoreRefusedError";
}

/**
 * The restore stopped while it swapped the data in: the marker stays, so neither the server nor a
 * command runs on the part-restored data until the same restore runs again.
 */
export class RestoreInterruptedError extends Error {
  override readonly name = "RestoreInterruptedError";

  constructor(source: string, options: ErrorOptions) {
    const reason = options.cause instanceof Error ? `: ${options.cause.message}` : "";
    super(`The restore stopped midway${reason}. Run restore ${source} again`, options);
  }
}

export interface RestoreDependencies {
  /** A snapshot folder, a snapshot's name under `backups/`, or an archive, as the admin gave it. */
  readonly source: string;
  /** Where a relative source is read from: the admin's working folder. */
  readonly workingFolder: string;
  readonly dataFolder: string;
  readonly paths: DataPaths;
  /** The current database, open, which the `pre-restore` snapshot copies. */
  readonly database: Database;
  readonly backups: Pick<BackupService, "takeSnapshot">;
  /** The release's migrations, which the restored database's must all be among. */
  readonly migrationsFolder: string;
  readonly keySource: SecretKeySource;
  /**
   * Closes the current database and the file storage once the current data is kept: the swap
   * replaces the files they have open.
   */
  readonly releaseData: () => Promise<void>;
  /** The free space of the data folder's disk, which also holds the files unless they are moved. */
  readonly freeSpace: FreeSpace;
  /**
   * The free bytes on the disk `folder` is on, `statfs`'s by default: asked for each disk when the
   * files folder is on another disk than the data folder, as {@link freeSpace} gives one figure.
   */
  readonly freeBytesOn?: (folder: string) => Promise<number>;
  readonly clock: Clock;
  readonly logger: Logger;
}

export interface RestoreResult {
  /** The snapshot folder or archive restored, as an absolute path. */
  readonly restoredFrom: string;
  /** The `pre-restore` snapshot holding the data the restore replaced. */
  readonly keptAs: string;
  /** The archive's key replaced `secret.key` in the data folder; the old one is in {@link keptAs}. */
  readonly keyReplaced: boolean;
  /**
   * The key comes from a credential, and the archive's differs: it is written as
   * `<DATA_DIR>/restored-secret.key` for the root step or the admin to put in its place. The old
   * one is in {@link keptAs}.
   */
  readonly keyPending: boolean;
  /** How many connections the backup brought back, their tokens working again, even ones ended since. */
  readonly connections: number;
}

type RestoreSource =
  | { readonly kind: "snapshot"; readonly path: string }
  | { readonly kind: "archive"; readonly path: string };

/**
 * A restore's staging folders, both named `.restore-<ts>`: one in the data folder, for the
 * database and the key, and one in the files folder, for the files, as renaming them into
 * `files/` must stay on one filesystem. They are one folder while the files are in the data folder.
 */
interface StagingFolders {
  readonly folder: string;
  readonly filesFolder: string;
}

/** What the staging folders hold once whole. */
interface StagedData extends StagingFolders {
  readonly database: string;
  readonly files: string;
  /** The restored key, when the source holds one. */
  readonly key: string | undefined;
}

/** What happens to `secret.key`: decided before the swap, done during it. */
type KeyChange = "none" | "replace" | "pending";

/**
 * The restore's data step (docs/installation/updates-and-backups.md#restore, decision 0009), run as
 * the service user under the data volume's lock: it never stops or starts the service, so it runs
 * as it is in the container (decision 0021). In order:
 *
 * 1. stages the source's database and key in `<DATA_DIR>/.restore-<ts>/`, its files in the files
 *    folder's own (`<files folder>/.restore-<ts>/`, the same one while it is `DATA_DIR`), and
 *    checks the staged database, refusing a corrupt one or one from a newer release;
 * 2. keeps the current data as a `pre-restore` snapshot, the old key too when it changes;
 * 3. swaps the staged data in under the `restore-in-progress` marker.
 *
 * The files go into the files folder in use, as `dependencies.paths` names it; the restore keeps
 * that setting, which lives in the files folder state file and not in the database, and never
 * starts a move.
 *
 * Throws {@link RestoreRefusedError} for any failure before the swap, which changes nothing and
 * leaves no staging folder, and {@link RestoreInterruptedError} for one during it.
 */
export async function restoreBackup(dependencies: RestoreDependencies): Promise<RestoreResult> {
  const { dataFolder, paths, logger } = dependencies;
  const source = await resolveSource(dependencies);
  await removeDeadStagingFolders(dependencies);
  const name = `${RESTORE_STAGING_PREFIX}${fileTimestamp(dependencies.clock.now())}`;
  const staging: StagingFolders = {
    folder: join(dataFolder, name),
    filesFolder: join(paths.filesRoot, name),
  };
  let kept: Snapshot;
  let staged: StagedData;
  let keyChange: KeyChange;
  let connections: number;
  try {
    await checkFreeSpace(dependencies, source);
    staged = await stage(source, staging);
    checkStagedDatabase(staged.database, dependencies.migrationsFolder);
    clearBackupLock(staged.database);
    dropWaitingWebhookDeliveries(staged.database);
    connections = countConnections(staged.database);
    checkCurrentDatabase(dependencies);
    keyChange = await keyChangeFor(staged.key, dependencies.keySource);
    kept = await keepCurrentData(dependencies, source, keyChange);
    await dependencies.releaseData();
  } catch (error) {
    await removeStaging(staging);
    if (error instanceof RestoreRefusedError) throw error;
    throw new RestoreRefusedError(
      `The restore failed before it changed anything: ${messageOf(error)}`,
      {
        cause: error,
      },
    );
  }

  try {
    await swap(dependencies, source.path, staged, keyChange);
  } catch (error) {
    logger.error({ err: error, source: source.path }, "A restore stopped midway");
    throw new RestoreInterruptedError(source.path, { cause: error });
  }
  logger.info({ source: source.path, keptAs: kept.path, keyChange }, "Restored a backup");
  return {
    restoredFrom: source.path,
    keptAs: kept.path,
    keyReplaced: keyChange === "replace",
    keyPending: keyChange === "pending",
    connections,
  };
}

/**
 * A bare snapshot name is looked up under `backups/`; any other source is a path. A folder is a
 * snapshot, a file an archive.
 */
async function resolveSource(dependencies: RestoreDependencies): Promise<RestoreSource> {
  const { source, workingFolder, paths } = dependencies;
  const isBareName = !source.includes("/") && parseSnapshotName(source) !== undefined;
  const path = isBareName
    ? join(paths.backups, source)
    : isAbsolute(source)
      ? source
      : resolve(workingFolder, source);
  let isFolder: boolean;
  try {
    isFolder = (await stat(path)).isDirectory();
    if (isFolder) await readdir(path);
    else await (await open(path, "r")).close();
  } catch (error) {
    throw new RestoreRefusedError(unreadableSourceMessage(path, error), { cause: error });
  }
  if (!isFolder) return { kind: "archive", path };
  const isSnapshot =
    (await isFile(snapshotDatabasePath(path))) && (await isFolderAt(snapshotFilesPath(path)));
  if (!isSnapshot) {
    throw new RestoreRefusedError(
      `${path} isn't a snapshot folder: it must hold ${SNAPSHOT_DATABASE} and ${SNAPSHOT_FILES}/`,
    );
  }
  return { kind: "snapshot", path };
}

function unreadableSourceMessage(path: string, error: unknown): string {
  const code = codeOf(error);
  if (code === "ENOENT") return `${path} doesn't exist`;
  if (code === "EACCES" || code === "EPERM") {
    return `${path} can't be read by the user the restore runs as; make it readable by the service user`;
  }
  return `${path} can't be read: ${messageOf(error)}`;
}

/** The data folder, and the files folder when it is another. */
function rootsOf(dependencies: RestoreDependencies): readonly string[] {
  return [...new Set([dependencies.dataFolder, dependencies.paths.filesRoot])];
}

/** A dead restore's staging folders, in the data folder and in the files folder. */
async function removeDeadStagingFolders(dependencies: RestoreDependencies): Promise<void> {
  for (const root of rootsOf(dependencies)) {
    for (const name of await readdir(root)) {
      if (name.startsWith(RESTORE_STAGING_PREFIX)) {
        await rm(join(root, name), { recursive: true, force: true });
      }
    }
  }
}

async function removeStaging(staging: StagingFolders): Promise<void> {
  await rm(staging.filesFolder, { recursive: true, force: true });
  await rm(staging.folder, { recursive: true, force: true });
}

/** What staging the source writes: the database into the data folder, the files beside `files/`. */
interface StagingBytes {
  readonly database: number;
  readonly files: number;
}

/**
 * Asks for the staged copy plus the `pre-restore` copy of the current database, which goes into
 * `backups/` beside the files. A snapshot's files on the files folder's disk are hard-linked and
 * cost nothing; on another disk they are copied. With the files folder on another disk than the
 * data folder, each disk is asked for its own part.
 */
async function checkFreeSpace(
  dependencies: RestoreDependencies,
  source: RestoreSource,
): Promise<void> {
  const { dataFolder, paths } = dependencies;
  const currentDatabase = await sizeOf(paths.database);
  const filesDevice = (await stat(paths.filesRoot)).dev;
  const staged = await stagingBytes(source, filesDevice);
  if ((await stat(dataFolder)).dev === filesDevice) {
    requireFreeSpace(
      staged.database + staged.files + currentDatabase,
      await dependencies.freeSpace.availableBytes(),
      "the data volume",
    );
    return;
  }
  const freeBytesOn = dependencies.freeBytesOn ?? statfsFreeBytes;
  requireFreeSpace(
    staged.database,
    await freeBytesOn(dataFolder),
    `the data folder's disk (${dataFolder})`,
  );
  requireFreeSpace(
    staged.files + currentDatabase,
    await freeBytesOn(paths.filesRoot),
    `the files folder's disk (${paths.filesRoot})`,
  );
}

function requireFreeSpace(bytes: number, available: number, disk: string): void {
  const needed = bytes + FREE_SPACE_MARGIN_BYTES;
  if (available < needed) {
    throw new RestoreRefusedError(
      `There isn't enough free space on ${disk} for the restore: it needs about ${megabytes(needed)} MB, and ${megabytes(available)} MB are free`,
    );
  }
}

async function statfsFreeBytes(folder: string): Promise<number> {
  const stats = await statfs(folder, { bigint: true });
  return Number(stats.bavail * stats.bsize);
}

async function stagingBytes(source: RestoreSource, filesDevice: number): Promise<StagingBytes> {
  if (source.kind === "archive") {
    const database = await archiveDatabaseBytes(source.path);
    // The rest is the files, with the tar headers and padding: a little more than they take.
    return { database, files: (await stat(source.path)).size - database };
  }
  const database = (await stat(snapshotDatabasePath(source.path))).size;
  const filesFolder = snapshotFilesPath(source.path);
  if ((await stat(filesFolder)).dev === filesDevice) return { database, files: 0 };
  let files = 0;
  for (const name of await readdir(filesFolder)) files += await sizeOf(join(filesFolder, name));
  return { database, files };
}

/** The archive's database size, read from its headers alone: the bodies are skipped. */
async function archiveDatabaseBytes(archive: string): Promise<number> {
  let database = 0;
  await readArchiveRefusing(archive, (entry) => {
    if (entry.kind === "database") database = entry.size;
    return Promise.resolve();
  });
  return database;
}

async function stage(source: RestoreSource, staging: StagingFolders): Promise<StagedData> {
  await makePrivateFolder(staging.folder);
  if (staging.filesFolder !== staging.folder) await makePrivateFolder(staging.filesFolder);
  const staged: StagedData = {
    ...staging,
    database: join(staging.folder, SNAPSHOT_DATABASE),
    files: join(staging.filesFolder, SNAPSHOT_FILES),
    key: undefined,
  };
  await makePrivateFolder(staged.files);
  const key =
    source.kind === "snapshot"
      ? await stageSnapshot(source.path, staged)
      : await stageArchive(source.path, staged);
  await syncFolder(staged.files);
  if (staging.filesFolder !== staging.folder) await syncFolder(staging.filesFolder);
  await syncFolder(staging.folder);
  return { ...staged, key };
}

/**
 * Copies the database, never links it: the server writes to it. Links the files, as the snapshot
 * did. A `pre-restore` snapshot also holds the key it replaced, restored with it. Answers the
 * staged key's path, if any.
 */
async function stageSnapshot(snapshot: string, staged: StagedData): Promise<string | undefined> {
  await copyFileWhole(snapshotDatabasePath(snapshot), staged.database, PRIVATE_FILE_MODE);
  await chmod(staged.database, PRIVATE_FILE_MODE);
  const filesFolder = snapshotFilesPath(snapshot);
  for (const entry of await readdir(filesFolder, { withFileTypes: true })) {
    if (!entry.isFile() || !STORED_FILE_ID_PATTERN.test(entry.name)) {
      throw new RestoreRefusedError(`${join(filesFolder, entry.name)} isn't a stored file`);
    }
    await linkOrCopy(join(filesFolder, entry.name), join(staged.files, entry.name));
  }
  const snapshotKey = join(snapshot, ARCHIVE_SECRET_KEY);
  if (!(await isFile(snapshotKey))) return undefined;
  const key = join(staged.folder, ARCHIVE_SECRET_KEY);
  await writePrivateFile(key, readSecretKeyOrRefuse(snapshotKey));
  return key;
}

async function linkOrCopy(from: string, to: string): Promise<void> {
  try {
    await link(from, to);
  } catch (error) {
    // A snapshot copied to another volume can't be linked from.
    if (codeOf(error) !== "EXDEV") throw error;
    await copyFileWhole(from, to, STORED_FILE_MODE);
  }
  await chmod(to, STORED_FILE_MODE);
}

async function stageArchive(archive: string, staged: StagedData): Promise<string | undefined> {
  let key: string | undefined;
  await readArchiveRefusing(archive, async (entry) => {
    switch (entry.kind) {
      case "manifest":
        return;
      case "database":
        await writeStreamedFile(staged.database, entry.body, PRIVATE_FILE_MODE);
        return;
      case "file":
        await writeStreamedFile(join(staged.files, entry.id), entry.body, STORED_FILE_MODE);
        return;
      case "secret-key":
        key = join(staged.folder, ARCHIVE_SECRET_KEY);
        await writePrivateFile(key, entry.key);
        return;
    }
  });
  return key;
}

/** Reads the archive, refusing the restore for an archive that isn't a sound backup. */
async function readArchiveRefusing(
  archive: string,
  onEntry: (entry: ArchiveEntry) => Promise<void>,
): Promise<void> {
  try {
    await readBackupArchive(archive, onEntry);
  } catch (error) {
    if (error instanceof ArchiveRefusedError) {
      throw new RestoreRefusedError(error.message, { cause: error });
    }
    throw error;
  }
}

/**
 * Refuses a corrupt database, or one a newer release migrated: this release can't know its
 * schema. An older one is fine: the server migrates it as it starts.
 */
function checkStagedDatabase(file: string, migrationsFolder: string): void {
  let sqlite: BetterSqlite3.Database | undefined;
  try {
    sqlite = new BetterSqlite3(file, { readonly: true, fileMustExist: true });
    if (sqlite.pragma("integrity_check", { simple: true }) !== "ok") {
      throw new RestoreRefusedError("The backup's database is damaged; restore another backup");
    }
    const hasMigrations =
      sqlite
        .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'")
        .get() !== undefined;
    if (!hasMigrations) {
      throw new RestoreRefusedError("The backup's database isn't a NotHomeAlone database");
    }
    const newer = unknownMigrationTags(
      appliedMigrationTags(sqlite),
      migrationTags(migrationsFolder),
    );
    if (newer.length > 0) {
      throw new RestoreRefusedError(
        `The backup was taken by a newer release of NotHomeAlone (its database has migration ${newer.join(", ")}); update this server first`,
      );
    }
  } catch (error) {
    if (error instanceof RestoreRefusedError) throw error;
    throw new RestoreRefusedError(`The backup's database is damaged: ${messageOf(error)}`, {
      cause: error,
    });
  } finally {
    sqlite?.close();
  }
}

/**
 * Every snapshot's database copy was taken under the backup lock, so it holds the lock's row: left
 * in, a restore of a snapshot under 5 minutes old would find a backup running, and hold every
 * unlink, until its lease ran out. No backup runs on the restored data yet.
 */
function clearBackupLock(file: string): void {
  const sqlite = new BetterSqlite3(file, { fileMustExist: true });
  try {
    if (hasTable(sqlite, "backup_lock")) sqlite.exec("DELETE FROM backup_lock");
  } finally {
    sqlite.close();
  }
}

/**
 * What waited for a webhook when the backup was made happened long ago, and may have been sent since
 * (docs/integrations/webhooks.md#none-lost); the hourly chores then delete the events left with no
 * delivery.
 */
function dropWaitingWebhookDeliveries(file: string): void {
  const sqlite = new BetterSqlite3(file, { fileMustExist: true });
  try {
    if (hasTable(sqlite, "webhook_deliveries")) {
      sqlite.exec("DELETE FROM webhook_deliveries WHERE state = 'waiting'");
    }
  } finally {
    sqlite.close();
  }
}

/** The connections not ended in the restored database; none in one from before they were built. */
function countConnections(file: string): number {
  const sqlite = new BetterSqlite3(file, { fileMustExist: true, readonly: true });
  try {
    if (!hasTable(sqlite, "connections")) return 0;
    const count = sqlite
      .prepare("SELECT count(*) FROM connections WHERE ended_at IS NULL")
      .pluck()
      .get();
    return Number(count);
  } finally {
    sqlite.close();
  }
}

function hasTable(sqlite: BetterSqlite3.Database, name: string): boolean {
  return (
    sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !==
    undefined
  );
}

/** A damaged current database can't be kept, and a restore must never lose data unkept. */
function checkCurrentDatabase(dependencies: RestoreDependencies): void {
  let result: unknown;
  try {
    result = dependencies.database.sqlite.pragma("quick_check", { simple: true });
  } catch (error) {
    result = messageOf(error);
  }
  if (result === "ok") return;
  throw new RestoreRefusedError(
    `The current database ${dependencies.paths.database} is damaged (${String(result)}), so it can't be kept before the restore. Move ${dependencies.dataFolder} aside by hand, keeping it, then run restore again`,
  );
}

/**
 * A key in the data folder is replaced by a differing restored one; a credential the service user
 * can't write, so a differing key waits beside the data for whoever can.
 */
async function keyChangeFor(
  stagedKey: string | undefined,
  keySource: SecretKeySource,
): Promise<KeyChange> {
  if (stagedKey === undefined) return "none";
  const restored = await readFile(stagedKey);
  const current =
    keySource.kind === "data-folder" && !(await isFile(keySource.path))
      ? undefined
      : readSecretKey(keySource.path);
  if (current !== undefined && current.equals(restored)) return "none";
  return keySource.kind === "credential" ? "pending" : "replace";
}

/**
 * Takes the `pre-restore` snapshot, adding the key the restore replaces, from the data folder or
 * the credential: restoring that snapshot puts the old key back the same way, so the restore can be
 * undone. Its pruning leaves the snapshot being restored, so an interrupted restore can run again
 * from it.
 */
async function keepCurrentData(
  dependencies: RestoreDependencies,
  source: RestoreSource,
  keyChange: KeyChange,
): Promise<Snapshot> {
  const isBackup =
    source.kind === "snapshot" && dirname(source.path) === dependencies.paths.backups;
  let kept: Snapshot;
  try {
    kept = await dependencies.backups.takeSnapshot("pre-restore", {
      keep: isBackup ? [basename(source.path)] : [],
    });
  } catch (error) {
    throw new RestoreRefusedError(
      `The current data couldn't be kept as a snapshot, so nothing was restored: ${messageOf(error)}`,
      { cause: error },
    );
  }
  if (keyChange !== "none" && (await isFile(dependencies.keySource.path))) {
    await writePrivateFile(
      join(kept.path, ARCHIVE_SECRET_KEY),
      await readFile(dependencies.keySource.path),
    );
  }
  return kept;
}

/**
 * Renames the staged data into place, each rename atomic, under the marker: a restore stopped
 * midway leaves it, and the server refuses to start on the mixed data until it runs again.
 */
async function swap(
  dependencies: RestoreDependencies,
  source: string,
  staged: StagedData,
  keyChange: KeyChange,
): Promise<void> {
  const { paths, dataFolder } = dependencies;
  await writeRestoreMarker(paths, source);
  await syncFolder(dataFolder);
  // The old database's journal must not be replayed into the restored one.
  await rm(`${paths.database}-wal`, { force: true });
  await rm(`${paths.database}-shm`, { force: true });
  await rename(staged.database, paths.database);
  await moveAside(paths.files, join(staged.filesFolder, REPLACED_FILES));
  await rename(staged.files, paths.files);
  await emptyFolder(paths.filesIncoming);
  await swapKey(dependencies, staged, keyChange);
  await syncFolder(dirname(paths.database));
  await syncFolder(paths.files);
  for (const root of rootsOf(dependencies)) await syncFolder(root);
  await removeRestoreMarker(paths);
  await removeStaging(staged);
  for (const root of rootsOf(dependencies)) await syncFolder(root);
}

async function swapKey(
  dependencies: RestoreDependencies,
  staged: StagedData,
  keyChange: KeyChange,
): Promise<void> {
  const pendingKey = join(dependencies.dataFolder, RESTORED_SECRET_KEY);
  if (keyChange === "replace" && staged.key !== undefined) {
    await rename(staged.key, dependencies.keySource.path);
  } else if (keyChange === "pending" && staged.key !== undefined) {
    await rename(staged.key, pendingKey);
  }
  // A key an earlier restore left pending belongs to data this restore replaced.
  if (keyChange !== "pending") await rm(pendingKey, { force: true });
}

/** A restore that stopped before renaming the staged files in left no `files/`. */
async function moveAside(folder: string, aside: string): Promise<void> {
  try {
    await rename(folder, aside);
  } catch (error) {
    if (codeOf(error) !== "ENOENT") throw error;
  }
}

async function emptyFolder(folder: string): Promise<void> {
  for (const name of await readdir(folder)) {
    await rm(join(folder, name), { recursive: true, force: true });
  }
}

function readSecretKeyOrRefuse(path: string): Buffer {
  try {
    return readSecretKey(path);
  } catch (error) {
    throw new RestoreRefusedError(
      `${path} isn't a secret key of exactly ${String(SECRET_KEY_BYTES)} bytes`,
      { cause: error },
    );
  }
}

async function writeStreamedFile(
  path: string,
  body: AsyncIterable<Uint8Array>,
  mode: number,
): Promise<void> {
  const file = await open(path, "wx", PRIVATE_FILE_MODE);
  try {
    for await (const chunk of body) {
      let done = 0;
      while (done < chunk.byteLength) {
        const { bytesWritten } = await file.write(chunk, done, chunk.byteLength - done);
        done += bytesWritten;
      }
    }
    await file.sync();
  } finally {
    await file.close();
  }
  await chmod(path, mode);
}

async function writePrivateFile(path: string, bytes: Uint8Array): Promise<void> {
  const file = await open(path, "wx", PRIVATE_FILE_MODE);
  try {
    await file.writeFile(bytes);
    await file.sync();
  } finally {
    await file.close();
  }
  // The umask may have taken bits off; the mode is set exactly.
  await chmod(path, PRIVATE_FILE_MODE);
}

async function makePrivateFolder(folder: string): Promise<void> {
  await mkdir(folder, { mode: PRIVATE_FOLDER_MODE });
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

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch (error) {
    if (codeOf(error) === "ENOENT") return false;
    throw error;
  }
}

async function isFolderAt(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch (error) {
    if (codeOf(error) === "ENOENT") return false;
    throw error;
  }
}

async function sizeOf(path: string): Promise<number> {
  try {
    return (await stat(path)).size;
  } catch (error) {
    if (codeOf(error) === "ENOENT") return 0;
    throw error;
  }
}

function megabytes(bytes: number): string {
  return String(Math.ceil(bytes / MEGABYTE));
}

function codeOf(error: unknown): string | undefined {
  return error instanceof Error && "code" in error && typeof error.code === "string"
    ? error.code
    : undefined;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
