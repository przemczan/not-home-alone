import { statfs } from "node:fs/promises";

/** The free space of the volume the data folder is on, which uploads must not take under the reserve. */
export interface FreeSpace {
  /** Bytes an unprivileged process may still write. */
  availableBytes(): Promise<number>;
}

/** The free space of the volume `path` is on, as the operating system reports it now. */
export class StatfsFreeSpace implements FreeSpace {
  readonly #path: string;

  constructor(path: string) {
    this.#path = path;
  }

  async availableBytes(): Promise<number> {
    const stats = await statfs(this.#path, { bigint: true });
    return Number(stats.bavail * stats.bsize);
  }
}
