import { statfs } from "node:fs/promises";

/**
 * The free space uploads must not take under the reserve: the data folder's disk, for the database,
 * and the files folder's, for the files and their snapshots, when it is another.
 */
export interface FreeSpace {
  /** Bytes an unprivileged process may still write, on the fullest of the disks. */
  availableBytes(): Promise<number>;
}

/** The least free space of the volumes the paths are on, as the operating system reports it now. */
export class StatfsFreeSpace implements FreeSpace {
  readonly #paths: readonly string[];

  constructor(paths: string | readonly string[]) {
    this.#paths = typeof paths === "string" ? [paths] : [...new Set(paths)];
  }

  async availableBytes(): Promise<number> {
    const available = await Promise.all(
      this.#paths.map(async (path) => {
        const stats = await statfs(path, { bigint: true });
        return Number(stats.bavail * stats.bsize);
      }),
    );
    return Math.min(...available);
  }
}
