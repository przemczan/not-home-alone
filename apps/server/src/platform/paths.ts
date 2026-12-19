import { chmodSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

/** Where the server keeps its data inside `DATA_DIR` (docs/installation/install-script.md, Paths). */
export interface DataPaths {
  /** The SQLite database file. */
  readonly database: string;
  /** Snapshots, such as the one taken before migrating. */
  readonly backups: string;
  /** Stored files, each written once and read-only (docs/architecture/decisions/0017-write-once-storage-port.md). */
  readonly files: string;
  /** Files being written, renamed into `files` once whole; on the same filesystem, so the rename is atomic. */
  readonly filesIncoming: string;
  /** Each image or video being prepared, in a folder of its own; emptied at start. */
  readonly mediaWork: string;
  /**
   * The Location module's map file (docs/location/maps.md#the-map-file): public data downloaded
   * again at any time, so backups leave it out (they take `files`, the database and nothing else).
   */
  readonly maps: string;
  /** The data volume's lock, held by a running server or a restore (`instance-lock.ts`). */
  readonly lock: string;
  /** Present while a restore swaps the data in; names the restore's source. */
  readonly restoreMarker: string;
}

export function dataPaths(dataDir: string): DataPaths {
  return {
    database: join(dataDir, "db", "nothomealone.sqlite"),
    backups: join(dataDir, "backups"),
    files: join(dataDir, "files"),
    filesIncoming: join(dataDir, "files-incoming"),
    mediaWork: join(dataDir, "media-work"),
    maps: join(dataDir, "maps"),
    lock: join(dataDir, "nothomealone.lock"),
    restoreMarker: join(dataDir, "restore-in-progress"),
  };
}

const PRIVATE_FOLDER = 0o700;

/** Creates the data folders, readable by the service's user alone. */
export function ensureDataFolders(paths: DataPaths): void {
  for (const folder of [
    dirname(paths.database),
    paths.backups,
    paths.files,
    paths.filesIncoming,
    paths.mediaWork,
    paths.maps,
  ]) {
    mkdirSync(folder, { recursive: true, mode: PRIVATE_FOLDER });
    // mkdir leaves an existing folder's mode, and the umask may widen a new one's.
    chmodSync(folder, PRIVATE_FOLDER);
  }
}
