import { chmodSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { filesRootOf, readFilesFolderState } from "./storage/files-folder-state.ts";

/**
 * Where the server keeps its data (docs/installation/install-script.md, Paths): the database and
 * its companions in `DATA_DIR`, the files and their snapshots in the files folder, which is
 * `DATA_DIR` unless the admin chose another (docs/architecture/decisions/0008-file-storage.md).
 */
export interface DataPaths {
  /** The SQLite database file. */
  readonly database: string;
  /** The files folder now in use: `DATA_DIR`, or the folder the admin chose. */
  readonly filesRoot: string;
  /** Snapshots, such as the one taken before migrating; beside the files, so they hard-link them. */
  readonly backups: string;
  /** Stored files, each written once and read-only (docs/architecture/decisions/0017-write-once-storage-port.md). */
  readonly files: string;
  /** Files being written, renamed into `files` once whole; on the same filesystem, so the rename is atomic. */
  readonly filesIncoming: string;
  /** Each image or video being prepared, in a folder of its own; emptied at start. */
  readonly mediaWork: string;
  /**
   * Where a snapshot's database copy is made before it is copied into `backups`: local, as SQLite
   * needs working file locks on the file it writes, and the files folder may be a network share.
   */
  readonly snapshotWork: string;
  /**
   * The Location module's map file (docs/location/maps.md#the-map-file): public data downloaded
   * again at any time, so backups leave it out (they take `files`, the database and nothing else).
   */
  readonly maps: string;
  /** The data volume's lock, held by a running server or a restore (`instance-lock.ts`). */
  readonly lock: string;
  /** Present while a restore swaps the data in; names the restore's source. */
  readonly restoreMarker: string;
  /** The files folder in use and the one the admin wants (`storage/files-folder-state.ts`). */
  readonly filesFolderState: string;
}

/** The paths of a data folder whose files folder is `filesRoot`, `dataDir` itself by default. */
export function dataPaths(dataDir: string, filesRoot: string = dataDir): DataPaths {
  return {
    database: join(dataDir, "db", "nothomealone.sqlite"),
    filesRoot,
    backups: join(filesRoot, "backups"),
    files: join(filesRoot, "files"),
    filesIncoming: join(filesRoot, "files-incoming"),
    mediaWork: join(dataDir, "media-work"),
    snapshotWork: join(dataDir, "snapshot-work"),
    maps: join(dataDir, "maps"),
    lock: join(dataDir, "nothomealone.lock"),
    restoreMarker: join(dataDir, "restore-in-progress"),
    filesFolderState: join(dataDir, "files-folder.json"),
  };
}

/**
 * The paths of the data folder with the files folder its state file names as in use, for the
 * commands (a restore, a backup): they never settle a pending move, which only the server's start
 * does (`storage/files-folder-move.ts`).
 */
export function configuredDataPaths(dataDir: string): DataPaths {
  const state = readFilesFolderState(dataPaths(dataDir).filesFolderState);
  return dataPaths(dataDir, filesRootOf(state, dataDir));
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
    paths.snapshotWork,
    paths.maps,
  ]) {
    mkdirSync(folder, { recursive: true, mode: PRIVATE_FOLDER });
    // mkdir leaves an existing folder's mode, and the umask may widen a new one's.
    chmodSync(folder, PRIVATE_FOLDER);
  }
}
