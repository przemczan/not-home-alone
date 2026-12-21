import { randomUUID } from "node:crypto";
import { open, realpath, rename, rm, stat, statfs } from "node:fs/promises";
import { isAbsolute, join, normalize, relative, sep } from "node:path";
import { eq } from "drizzle-orm";
import type { Clock } from "../clock.ts";
import type { Db } from "../database/open.ts";
import { backupTarget } from "../database/schema.ts";
import { BackupTargetRefusedError, type BackupTarget, type TargetProblem } from "./backup-types.ts";
import { openTarFile, type TarSink } from "./tar-writer.ts";

/**
 * Every filesystem call made on the target folder (and on the data folder to compare with it), so
 * tests can fake other devices, unmounted disks, read-only folders and full disks, even as root.
 */
export interface TargetFs {
  /** Follows links; rejects with the system's error, such as `ENOENT`. */
  stat(path: string): Promise<{ readonly device: number; readonly isDirectory: boolean }>;
  realpath(path: string): Promise<string>;
  /** Bytes an unprivileged process may still write on the volume `path` is on. */
  freeBytes(path: string): Promise<number>;
  /** Creates and deletes a file in `folder`; rejects with the system's error when it can't. */
  probeWrite(folder: string): Promise<void>;
  /** A new file, never over an existing one, mode 0600. */
  createPrivateFile(path: string): Promise<TarSink>;
  rename(from: string, to: string): Promise<void>;
  /** Makes a rename in `folder` durable. */
  syncFolder(folder: string): Promise<void>;
  /** Removes the file; nothing when it doesn't exist. */
  remove(path: string): Promise<void>;
}

export const nodeTargetFs: TargetFs = {
  stat: async (path) => {
    const stats = await stat(path);
    return { device: stats.dev, isDirectory: stats.isDirectory() };
  },
  realpath: (path) => realpath(path),
  freeBytes: async (path) => {
    const stats = await statfs(path, { bigint: true });
    return Number(stats.bavail * stats.bsize);
  },
  probeWrite: async (folder) => {
    const probe = join(folder, `.nothomealone-probe-${randomUUID()}`);
    const file = await open(probe, "wx", 0o600);
    await file.close();
    await rm(probe);
  },
  createPrivateFile: (path) => openTarFile(path),
  rename: (from, to) => rename(from, to),
  syncFolder: async (folder) => {
    const handle = await open(folder, "r");
    try {
      await handle.sync();
    } finally {
      await handle.close();
    }
  },
  remove: (path) => rm(path, { force: true }),
};

export interface BackupTargetsDependencies {
  readonly db: Db;
  /** The data folder, which the target must be off: neither inside it nor on its disk. */
  readonly dataFolder: string;
  /**
   * The files folders now: the one in use and the one a pending move goes to. The target must be
   * off them too, as an archive is lost with the disk the files are on.
   */
  readonly filesFolders: () => readonly string[];
  readonly clock: Clock;
  readonly fs?: TargetFs;
}

/** A files folder as the target is compared with it. */
interface FilesFolderOnDisk {
  readonly path: string;
  readonly real: string;
  /** Undefined while the folder doesn't exist. */
  readonly device: number | undefined;
}

const TARGET_ROW_ID = 1;
const NOT_WRITABLE_CODES = new Set(["EACCES", "EPERM", "EROFS"]);
const MISSING_CODES = new Set(["ENOENT", "ENOTDIR"]);
const OUT_OF_SPACE_CODES = new Set(["ENOSPC", "EDQUOT"]);

/**
 * The folder off the server archives go to, as `sudo nothomealone backup-target` sets it
 * (docs/installation/updates-and-backups.md#backups). The admin mounts a USB disk or a NAS there;
 * the folder's device is kept when it is set, so a disk unmounted later, which leaves the empty
 * mount point on the server's own disk, reads as not mounted rather than filling that disk.
 */
export class BackupTargets {
  readonly #db: Db;
  readonly #dataFolder: string;
  readonly #filesFolders: () => readonly string[];
  readonly #clock: Clock;
  readonly #fs: TargetFs;

  constructor(dependencies: BackupTargetsDependencies) {
    this.#db = dependencies.db;
    this.#dataFolder = dependencies.dataFolder;
    this.#filesFolders = dependencies.filesFolders;
    this.#clock = dependencies.clock;
    this.#fs = dependencies.fs ?? nodeTargetFs;
  }

  /**
   * Checks the folder is a writable folder off the data folder's and the files folders' disks, then
   * stores it.
   */
  async set(folder: string): Promise<BackupTarget> {
    if (!isAbsolute(folder)) {
      throw new BackupTargetRefusedError("not-absolute", `${folder} is not an absolute path`);
    }
    const normalised = withoutTrailingSeparator(normalize(folder));
    let stats: Awaited<ReturnType<TargetFs["stat"]>>;
    try {
      stats = await this.#fs.stat(normalised);
    } catch (error) {
      if (MISSING_CODES.has(codeOf(error))) {
        throw new BackupTargetRefusedError("missing", `${normalised} doesn't exist`, {
          cause: error,
        });
      }
      throw error;
    }
    if (!stats.isDirectory) {
      throw new BackupTargetRefusedError("not-a-folder", `${normalised} is not a folder`);
    }
    const [real, realData] = await Promise.all([
      this.#fs.realpath(normalised),
      this.#fs.realpath(this.#dataFolder),
    ]);
    if (isWithin(realData, real) || isWithin(real, realData)) {
      throw new BackupTargetRefusedError(
        "inside-data-folder",
        `${normalised} and the data folder ${this.#dataFolder} are inside one another`,
      );
    }
    const data = await this.#fs.stat(this.#dataFolder);
    if (data.device === stats.device) {
      throw new BackupTargetRefusedError(
        "same-device",
        `${normalised} is on the data folder's disk: an archive there is lost with the server's disk`,
      );
    }
    await this.#refuseOnFilesFolders(normalised, real, stats.device);
    try {
      await this.#fs.probeWrite(normalised);
    } catch (error) {
      throw new BackupTargetRefusedError("not-writable", `${normalised} is not writable`, {
        cause: error,
      });
    }
    const target: BackupTarget = {
      folder: normalised,
      device: stats.device,
      changedAt: this.#clock.now(),
    };
    this.#db
      .insert(backupTarget)
      .values({ id: TARGET_ROW_ID, ...target })
      .onConflictDoUpdate({ target: backupTarget.id, set: target })
      .run();
    return target;
  }

  /** Refuses a target inside, holding or on the disk of a files folder that isn't the data folder. */
  async #refuseOnFilesFolders(normalised: string, real: string, device: number): Promise<void> {
    for (const folder of await this.#filesFoldersOnDisk()) {
      if (isWithin(folder.real, real) || isWithin(real, folder.real)) {
        throw new BackupTargetRefusedError(
          "inside-files-folder",
          `${normalised} and the files folder ${folder.path} are inside one another`,
        );
      }
      if (folder.device === device) {
        throw new BackupTargetRefusedError(
          "files-folder-device",
          `${normalised} is on the files folder ${folder.path}'s disk: an archive there is lost with the files`,
        );
      }
    }
  }

  /**
   * The files folders other than the data folder, which `set` checks on its own, with their real
   * paths and devices. One that doesn't exist yet, such as a wanted folder on a disk not mounted,
   * is compared by its path alone.
   */
  async #filesFoldersOnDisk(): Promise<readonly FilesFolderOnDisk[]> {
    const found: FilesFolderOnDisk[] = [];
    for (const path of this.#filesFolders()) {
      if (path === this.#dataFolder) continue;
      try {
        const [real, stats] = await Promise.all([this.#fs.realpath(path), this.#fs.stat(path)]);
        found.push({ path, real, device: stats.device });
      } catch (error) {
        if (!MISSING_CODES.has(codeOf(error))) throw error;
        found.push({ path, real: path, device: undefined });
      }
    }
    return found;
  }

  clear(): void {
    this.#db.delete(backupTarget).where(eq(backupTarget.id, TARGET_ROW_ID)).run();
  }

  current(): BackupTarget | undefined {
    return this.#db
      .select({
        folder: backupTarget.folder,
        device: backupTarget.device,
        changedAt: backupTarget.changedAt,
      })
      .from(backupTarget)
      .where(eq(backupTarget.id, TARGET_ROW_ID))
      .get();
  }

  /**
   * Why an archive of about `neededBytes` can't be written now; undefined when it can. Read before
   * each archive, as the disk may have been unplugged or filled since the target was set.
   */
  async check(target: BackupTarget, neededBytes: number): Promise<TargetProblem | undefined> {
    let device: number;
    try {
      const stats = await this.#fs.stat(target.folder);
      if (!stats.isDirectory) return "target-missing";
      device = stats.device;
    } catch (error) {
      const problem = targetProblemOf(error);
      if (problem === undefined) throw error;
      return problem;
    }
    const data = await this.#fs.stat(this.#dataFolder);
    if (device !== target.device || device === data.device) return "not-mounted";
    // A disk now holding the files is no copy off them: read as the target's own disk not mounted,
    // as when its mount point is left on the data folder's disk.
    const filesFolders = await this.#filesFoldersOnDisk();
    if (filesFolders.some((folder) => folder.device === device)) return "not-mounted";
    try {
      await this.#fs.probeWrite(target.folder);
    } catch (error) {
      const problem = targetProblemOf(error);
      if (problem === undefined) throw error;
      return problem;
    }
    const free = await this.#fs.freeBytes(target.folder);
    return free < neededBytes ? "out-of-space" : undefined;
  }

  /**
   * Free bytes on the current target, for Settings › Backups; undefined when it isn't set, isn't
   * mounted (the mount point's own disk would be read instead) or can't be read.
   */
  async freeBytes(): Promise<number | undefined> {
    const target = this.current();
    if (target === undefined) return undefined;
    try {
      const stats = await this.#fs.stat(target.folder);
      if (stats.device !== target.device) return undefined;
      return await this.#fs.freeBytes(target.folder);
    } catch {
      return undefined;
    }
  }
}

/** The target's fault behind a system error; undefined for any other. */
export function targetProblemOf(error: unknown): TargetProblem | undefined {
  const code = codeOf(error);
  if (MISSING_CODES.has(code)) return "target-missing";
  if (NOT_WRITABLE_CODES.has(code)) return "not-writable";
  if (OUT_OF_SPACE_CODES.has(code)) return "out-of-space";
  return undefined;
}

export function codeOf(error: unknown): string {
  return error instanceof Error && "code" in error && typeof error.code === "string"
    ? error.code
    : "";
}

/** Whether `path` is `folder` or inside it; both real paths. */
function isWithin(folder: string, path: string): boolean {
  const between = relative(folder, path);
  return (
    between === "" || (between !== ".." && !between.startsWith(`..${sep}`) && !isAbsolute(between))
  );
}

function withoutTrailingSeparator(path: string): string {
  return path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
}
