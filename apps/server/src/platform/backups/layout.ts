import { join } from "node:path";

/**
 * Where backups live and what they are named (docs/installation/updates-and-backups.md#backups):
 * the contract the backup run, the restore command and Settings › Backups share.
 *
 * - A snapshot is the folder `<backups>/<kind>-<UTC timestamp>/`, holding the database copy
 *   `nothomealone.sqlite` and `files/`, hard links of the stored files. It is built in
 *   `.incoming-<name>/` and renamed once whole.
 * - An archive is the file `nothomealone-<UTC timestamp>.tar` in the target folder, written as
 *   `<name>.partial` first. Its entries are `backup.json` ({@link ArchiveManifest}),
 *   `nothomealone.sqlite`, `files/<id>` and `secret.key`.
 * - Nothing else of the data folder is in either. `maps/`, Location's map file, is left out by
 *   design (docs/location/decisions/0005-maps-and-place-names.md): public data of gigabytes, which
 *   the admin downloads again; a restore leaves the one in place.
 */

/**
 * A `pre-restore` snapshot keeps the data a restore replaced; when the restore replaced
 * `secret.key` in the data folder, it also holds the old key as {@link ARCHIVE_SECRET_KEY}.
 */
export const SNAPSHOT_KINDS = ["daily", "manual", "pre-update", "pre-restore"] as const;
export type SnapshotKind = (typeof SNAPSHOT_KINDS)[number];

/** Snapshots and archives are the service user's alone (decision 0007). */
export const PRIVATE_FILE_MODE = 0o600;
export const PRIVATE_FOLDER_MODE = 0o700;

/** The database copy's name, in a snapshot and in an archive. */
export const SNAPSHOT_DATABASE = "nothomealone.sqlite";
/** The stored files' folder, in a snapshot and in an archive. */
export const SNAPSHOT_FILES = "files";
/** A snapshot being built; any left at a run's start is a dead run's, and removed. */
export const INCOMING_PREFIX = ".incoming-";

export const ARCHIVE_MANIFEST = "backup.json";
export const ARCHIVE_SECRET_KEY = "secret.key";
export const ARCHIVE_FORMAT = 1;
/**
 * A restored key a restore couldn't put in place, in the data folder: the server reads its key
 * from a credential the service user can't write, so the root step or the admin replaces the
 * credential with it (docs/installation/updates-and-backups.md#restore).
 */
export const RESTORED_SECRET_KEY = "restored-secret.key";
/** A restore's staging folder in the data folder; any left at a restore's start is a dead one's. */
export const RESTORE_STAGING_PREFIX = ".restore-";

/** An archive being written; removed when the write fails. */
export const PARTIAL_SUFFIX = ".partial";

/** The `backup.json` entry of an archive. */
export interface ArchiveManifest {
  readonly format: typeof ARCHIVE_FORMAT;
  /** The server's release that wrote it. */
  readonly release: string;
  /** The snapshot's time, as an ISO 8601 UTC string. */
  readonly takenAt: string;
  readonly kind: SnapshotKind;
}

const TIMESTAMP = String.raw`(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(\d{3})Z`;
const SNAPSHOT_NAME_PATTERN = new RegExp(`^(${SNAPSHOT_KINDS.join("|")})-${TIMESTAMP}$`);
const ARCHIVE_NAME_PATTERN = new RegExp(`^nothomealone-${TIMESTAMP}\\.tar$`);

/** `20261212T143500123Z`: UTC, sortable, and safe in a file name. */
export function fileTimestamp(at: Date): string {
  return at.toISOString().replaceAll(/[-:.]/g, "");
}

export function snapshotName(kind: SnapshotKind, takenAt: Date): string {
  return `${kind}-${fileTimestamp(takenAt)}`;
}

export function incomingSnapshotName(name: string): string {
  return `${INCOMING_PREFIX}${name}`;
}

export interface ParsedSnapshotName {
  readonly kind: SnapshotKind;
  readonly takenAt: Date;
}

/** A snapshot folder's kind and time; undefined for any other name, such as `pre-migration-…`. */
export function parseSnapshotName(name: string): ParsedSnapshotName | undefined {
  const match = SNAPSHOT_NAME_PATTERN.exec(name);
  const kind = match?.[1];
  if (match === null || !isSnapshotKind(kind)) return undefined;
  const takenAt = timestampOf(match.slice(2));
  if (takenAt === undefined) return undefined;
  return { kind, takenAt };
}

function isSnapshotKind(kind: string | undefined): kind is SnapshotKind {
  return SNAPSHOT_KINDS.some((known) => known === kind);
}

export function archiveName(takenAt: Date): string {
  return `nothomealone-${fileTimestamp(takenAt)}.tar`;
}

/** An archive's time; undefined for any other name, partial archives included. */
export function parseArchiveName(name: string): Date | undefined {
  const match = ARCHIVE_NAME_PATTERN.exec(name);
  return match === null ? undefined : timestampOf(match.slice(1));
}

/** The snapshot's database copy. */
export function snapshotDatabasePath(snapshotPath: string): string {
  return join(snapshotPath, SNAPSHOT_DATABASE);
}

/** The snapshot's folder of stored files. */
export function snapshotFilesPath(snapshotPath: string): string {
  return join(snapshotPath, SNAPSHOT_FILES);
}

function timestampOf(parts: readonly (string | undefined)[]): Date | undefined {
  const [year, month, day, hour, minute, second, millisecond] = parts;
  const at = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}.${millisecond}Z`);
  // A name such as month 13 or 31 February parses to no date, or to another day.
  const roundTrips =
    !Number.isNaN(at.getTime()) &&
    fileTimestamp(at) === `${year}${month}${day}T${hour}${minute}${second}${millisecond}Z`;
  return roundTrips ? at : undefined;
}
