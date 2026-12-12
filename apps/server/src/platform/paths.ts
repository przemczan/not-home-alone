import { chmodSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

/** Where the server keeps its data inside `DATA_DIR` (docs/installation/install-script.md, Paths). */
export interface DataPaths {
  /** The SQLite database file. */
  readonly database: string;
  /** Snapshots, such as the one taken before migrating. */
  readonly backups: string;
  /** Uploaded files. */
  readonly files: string;
}

export function dataPaths(dataDir: string): DataPaths {
  return {
    database: join(dataDir, "db", "nothomealone.sqlite"),
    backups: join(dataDir, "backups"),
    files: join(dataDir, "files"),
  };
}

const PRIVATE_FOLDER = 0o700;

/** Creates the data folders, readable by the service's user alone. */
export function ensureDataFolders(paths: DataPaths): void {
  for (const folder of [dirname(paths.database), paths.backups, paths.files]) {
    mkdirSync(folder, { recursive: true, mode: PRIVATE_FOLDER });
    // mkdir leaves an existing folder's mode, and the umask may widen a new one's.
    chmodSync(folder, PRIVATE_FOLDER);
  }
}
