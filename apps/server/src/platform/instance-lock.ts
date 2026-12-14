import { chmodSync, closeSync, openSync } from "node:fs";
import { dirname } from "node:path";
import BetterSqlite3 from "better-sqlite3";
import type { DataPaths } from "./paths.ts";

const OWNER_ONLY = 0o600;

/** The data volume is held by a running server or a restore: this process must not touch it. */
export class DataInUseError extends Error {
  override readonly name = "DataInUseError";

  constructor(dataFolder: string, options?: ErrorOptions) {
    super(`Another NotHomeAlone server or a restore is using ${dataFolder}`, options);
  }
}

/** The held lock; {@link release} frees it, and so does the process's end. */
export interface InstanceLock {
  /** A second call does nothing. */
  release(): void;
}

/**
 * Takes the data volume's lock (docs/installation/updates-and-backups.md#restore), which the
 * server holds while it runs and a restore while it swaps the data, so neither runs under the
 * other. Throws {@link DataInUseError} at once when it is held.
 *
 * The lock is SQLite's own exclusive lock on `nothomealone.lock`, an open `BEGIN EXCLUSIVE`:
 * an `fcntl` lock, freed by the kernel when the process dies, held by PID 1 in a container as by
 * any process, and seen across containers sharing the volume. It needs no dependency and no stale
 * lock clean-up.
 */
export function takeInstanceLock(paths: Pick<DataPaths, "lock">): InstanceLock {
  // Made private before SQLite opens it, as the database file is.
  closeSync(openSync(paths.lock, "a", OWNER_ONLY));
  chmodSync(paths.lock, OWNER_ONLY);
  const connection = new BetterSqlite3(paths.lock, { timeout: 0 });
  try {
    connection.pragma("locking_mode = EXCLUSIVE");
    connection.exec("BEGIN EXCLUSIVE");
  } catch (error) {
    connection.close();
    if (isBusy(error)) throw new DataInUseError(dirname(paths.lock), { cause: error });
    throw error;
  }
  return {
    release() {
      if (connection.open) connection.close();
    },
  };
}

function isBusy(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "SQLITE_BUSY";
}
