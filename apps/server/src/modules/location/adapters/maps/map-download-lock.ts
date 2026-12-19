import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { tryExclusiveFileLock } from "../../../../platform/instance-lock.ts";
import type { HeldMapDownloadLock, MapDownloadLock } from "../../ports/map-file.ts";

/** In the maps folder, which nothing backs up; the map file store's sweep leaves it alone. */
const LOCK_FILE = "download.lock";
const PRIVATE_FOLDER = 0o700;

/**
 * The map download's lock, `<data>/maps/download.lock`, so the server's download and the admin
 * command's, two processes, never write into the folder together. It is the data volume's lock
 * pattern (platform/instance-lock.ts): SQLite's exclusive lock on the file, which the kernel frees
 * when the holder dies, so a stopped download leaves no stale lock to clean up.
 */
export class FileMapDownloadLock implements MapDownloadLock {
  readonly #folder: string;

  constructor(folder: string) {
    this.#folder = folder;
  }

  take(): HeldMapDownloadLock | undefined {
    mkdirSync(this.#folder, { recursive: true, mode: PRIVATE_FOLDER });
    return tryExclusiveFileLock(join(this.#folder, LOCK_FILE));
  }
}
