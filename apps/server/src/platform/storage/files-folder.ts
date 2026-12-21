import { randomUUID } from "node:crypto";
import { chmod, link, open, readdir, realpath, rm, stat, statfs } from "node:fs/promises";
import { isAbsolute, join, normalize, relative, sep } from "node:path";
import type {
  FilesFolder,
  FilesFolderProblem,
  FilesFolderRefusal,
  FolderSuggestions,
  InstallMethod,
} from "@nothomealone/contracts";
import {
  filesRootOf,
  readFilesFolderState,
  writeFilesFolderState,
  type FilesFolderState,
} from "./files-folder-state.ts";

/**
 * Left in a files folder the server moved its files to, so a later choice of it (after a move
 * that stopped midway, or a move back) isn't refused as holding something else.
 */
export const FILES_FOLDER_MARKER = ".nothomealone-files";

/** Entries a folder may hold and still count as empty: a fresh ext4 disk's `lost+found`. */
const IGNORED_ENTRIES = new Set(["lost+found"]);

/**
 * Every filesystem call made on a chosen folder, so tests can fake other disks, unmounted ones and
 * folders the server can't write, even as root.
 */
export interface FilesFolderFs {
  /** Follows links; rejects with the system's error, such as `ENOENT`. */
  stat(path: string): Promise<{ readonly device: number; readonly isDirectory: boolean }>;
  realpath(path: string): Promise<string>;
  /** The names in a folder; rejects with the system's error. */
  list(folder: string): Promise<readonly string[]>;
  /** The names of a folder's subfolders, links to folders included; rejects with the system's error. */
  listFolders(folder: string): Promise<readonly string[]>;
  /** Creates and deletes a file in `folder`; rejects with the system's error when it can't. */
  probeWrite(folder: string): Promise<void>;
  /**
   * Whether a file in the folder `from` can be hard-linked into the folder `to`, by linking one:
   * never across disks, nor across two mounts of one disk, as systemd's ReadWritePaths= and a
   * container's volumes make. Rejects with the system's error for anything else.
   */
  canLink(from: string, to: string): Promise<boolean>;
  /** Bytes an unprivileged process may still write on the volume `path` is on. */
  freeBytes(path: string): Promise<number>;
  /**
   * Whether `path` is on a CIFS/SMB share, whose mount options (uid, file_mode, dir_mode) decide
   * every file's owner and mode, so a chmod there may be refused.
   */
  isSmbShare(path: string): Promise<boolean>;
  /** chmod; rejects with the system's error, such as `EPERM` from a share that refuses it. */
  setMode(path: string, mode: number): Promise<void>;
}

/** statfs `f_type` of CIFS, SMB2 and the old SMB (linux/magic.h). */
const SMB_FILESYSTEM_TYPES = new Set([0xff534d42, 0xfe534d42, 0x517b]);

export const nodeFilesFolderFs: FilesFolderFs = {
  stat: async (path) => {
    const stats = await stat(path);
    return { device: stats.dev, isDirectory: stats.isDirectory() };
  },
  realpath: (path) => realpath(path),
  list: (folder) => readdir(folder),
  listFolders: async (folder) => {
    const folders: string[] = [];
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (entry.isDirectory()) folders.push(entry.name);
      else if (entry.isSymbolicLink() && (await isFolder(join(folder, entry.name)))) {
        folders.push(entry.name);
      }
    }
    return folders;
  },
  probeWrite: async (folder) => {
    const probe = join(folder, `.nothomealone-probe-${randomUUID()}`);
    const file = await open(probe, "wx", 0o600);
    await file.close();
    await rm(probe);
  },
  canLink: async (from, to) => {
    const name = `.nothomealone-probe-${randomUUID()}`;
    const probe = join(from, name);
    const file = await open(probe, "wx", 0o600);
    await file.close();
    try {
      await link(probe, join(to, name));
      await rm(join(to, name));
      return true;
    } catch (error) {
      if (codeOf(error) === "EXDEV") return false;
      throw error;
    } finally {
      await rm(probe, { force: true });
    }
  },
  freeBytes: async (path) => {
    const stats = await statfs(path, { bigint: true });
    return Number(stats.bavail * stats.bsize);
  },
  isSmbShare: async (path) => SMB_FILESYSTEM_TYPES.has((await statfs(path)).type),
  setMode: (path, mode) => chmod(path, mode),
};

/** The folder can't be the files folder; {@link reasons} say why. */
export class FilesFolderRefusedError extends Error {
  override readonly name = "FilesFolderRefusedError";
  readonly reasons: readonly FilesFolderRefusal[];

  constructor(reason: FilesFolderRefusal, message: string, options?: ErrorOptions) {
    super(message, options);
    this.reasons = [reason];
  }
}

/** The backup target, which the files folder must be off, as `BackupTargets` keeps it. */
export interface BackupTargetFolder {
  readonly folder: string;
  readonly device: number;
}

export interface FilesFoldersDependencies {
  /** `DATA_DIR`, the files folder by default. */
  readonly dataFolder: string;
  /** The state file (`DataPaths.filesFolderState`). */
  readonly stateFile: string;
  readonly installMethod: InstallMethod;
  /** The backup target now, if one is set. */
  readonly backupTarget: () => BackupTargetFolder | undefined;
  /** Why this start couldn't move the files to the wanted folder; null when nothing went wrong. */
  readonly startProblem?: FilesFolderProblem | null;
  readonly fs?: FilesFolderFs;
}

/**
 * The files folder (docs/architecture/decisions/0008-file-storage.md): where the uploaded files and
 * their snapshots are kept, `DATA_DIR` unless the admin chose another. A choice is checked here and
 * kept for the next start, which moves the files (`files-folder-move.ts`); the server never
 * switches folders while it runs.
 */
export class FilesFolders {
  readonly #dataFolder: string;
  readonly #stateFile: string;
  readonly #installMethod: InstallMethod;
  readonly #backupTarget: () => BackupTargetFolder | undefined;
  readonly #startProblem: FilesFolderProblem | null;
  readonly #fs: FilesFolderFs;

  constructor(dependencies: FilesFoldersDependencies) {
    this.#dataFolder = normaliseFolder(dependencies.dataFolder);
    this.#stateFile = dependencies.stateFile;
    this.#installMethod = dependencies.installMethod;
    this.#backupTarget = dependencies.backupTarget;
    this.#startProblem = dependencies.startProblem ?? null;
    this.#fs = dependencies.fs ?? nodeFilesFolderFs;
  }

  /** The files folder in use, and the one the next start moves to; read from the state file. */
  async current(): Promise<FilesFolder> {
    const state = this.#state();
    const inUse = filesRootOf(state, this.#dataFolder);
    const wanted = state.wanted?.folder ?? null;
    return {
      inUse,
      isDataFolder: inUse === this.#dataFolder,
      wanted,
      accessNeeded: wanted !== null && !(await this.#isWritable(wanted)),
      problem: wanted === null ? null : this.#startProblem,
      freeSpaceBytes: await this.#fs.freeBytes(inUse).catch(() => null),
      installMethod: this.#installMethod,
    };
  }

  /**
   * The folders the files are in or are going to: a backup target must be off their disks.
   */
  folders(): readonly string[] {
    const state = this.#state();
    const inUse = filesRootOf(state, this.#dataFolder);
    return state.wanted === null ? [inUse] : [inUse, state.wanted.folder];
  }

  /**
   * Checks the folder and keeps it for the next start. A folder the server can't write yet is
   * kept too: the admin grants it access (`sudo nothomealone files-folder`, or a Compose mount),
   * which restarts the server. Choosing the folder in use cancels a pending move. Throws
   * {@link FilesFolderRefusedError} for a folder it can't use.
   */
  async choose(folder: string): Promise<FilesFolder> {
    if (!isAbsolute(folder)) {
      throw new FilesFolderRefusedError("not-absolute", `${folder} is not an absolute path`);
    }
    const normalised = normaliseFolder(folder);
    if (normalised === "/")
      throw new FilesFolderRefusedError("root", "The files folder can't be /");
    const state = this.#state();
    const inUse = filesRootOf(state, this.#dataFolder);
    if (normalised === inUse) return this.#keepWanted(null);
    if (normalised === this.#dataFolder) return this.useDataFolder();
    const device = await this.#checkFolder(normalised, inUse);
    return this.#keepWanted({ folder: normalised, device });
  }

  /** Moves the files back to the data folder at the next start; cancels a pending move. */
  async useDataFolder(): Promise<FilesFolder> {
    const state = this.#state();
    if (state.inUse === null) return this.#keepWanted(null);
    const { device } = await this.#fs.stat(this.#dataFolder);
    return this.#keepWanted({ folder: this.#dataFolder, device });
  }

  /**
   * The subfolders of the folder `path` names, up to its last `/`, by name only: what the files
   * folder field suggests. Only those holding the part being typed after it, those starting with it
   * first, so the cut to `max` keeps the best matches; hidden ones only when that part starts with a
   * `.`. A folder that doesn't exist or can't be read has none.
   */
  async suggestions(path: string, max: number): Promise<FolderSuggestions> {
    const typedFrom = path.lastIndexOf("/") + 1;
    const typed = path.slice(typedFrom);
    // Always from `/`, never the server's working folder, whatever `..` or relative path it gets.
    const parentFolder = normaliseFolder(join("/", path.slice(0, typedFrom)));
    const parent = parentFolder === "/" ? "/" : `${parentFolder}/`;
    let names: readonly string[];
    try {
      names = await this.#fs.listFolders(parentFolder);
    } catch {
      names = [];
    }
    const sorted = names
      .filter((name) => name.includes(typed) && (typed.startsWith(".") || !name.startsWith(".")))
      .toSorted((a, b) => a.localeCompare(b));
    const shown = [
      ...sorted.filter((name) => name.startsWith(typed)),
      ...sorted.filter((name) => !name.startsWith(typed)),
    ];
    return { path: parent, folders: shown.slice(0, max), truncated: shown.length > max };
  }

  async #checkFolder(folder: string, inUse: string): Promise<number> {
    let stats: Awaited<ReturnType<FilesFolderFs["stat"]>>;
    try {
      stats = await this.#fs.stat(folder);
    } catch (error) {
      if (codeOf(error) === "ENOENT" || codeOf(error) === "ENOTDIR") {
        throw new FilesFolderRefusedError("missing", `${folder} doesn't exist`, { cause: error });
      }
      // A folder on the way may not be entered, such as a desktop's /media/<user> automount:
      // granting the folder itself, as `files-folder` does, can't reach past it.
      if (codeOf(error) === "EACCES") {
        throw new FilesFolderRefusedError(
          "not-reachable",
          `The server may not enter a folder on the way to ${folder}`,
          { cause: error },
        );
      }
      throw error;
    }
    if (!stats.isDirectory) {
      throw new FilesFolderRefusedError("not-a-folder", `${folder} is not a folder`);
    }
    if ((await this.#fs.realpath(folder)) !== folder) {
      throw new FilesFolderRefusedError(
        "symbolic-link",
        `${folder} goes through a symbolic link; give its real path`,
      );
    }
    if (nested(folder, await this.#fs.realpath(this.#dataFolder))) {
      throw new FilesFolderRefusedError(
        "inside-data-folder",
        `${folder} and the data folder ${this.#dataFolder} are inside one another`,
      );
    }
    if (nested(folder, inUse)) {
      throw new FilesFolderRefusedError(
        "inside-files-folder",
        `${folder} and the files folder ${inUse} are inside one another`,
      );
    }
    const target = this.#backupTarget();
    if (target !== undefined) {
      if (nested(folder, target.folder)) {
        throw new FilesFolderRefusedError(
          "inside-backup-target",
          `${folder} and the backup target ${target.folder} are inside one another`,
        );
      }
      if (stats.device === target.device) {
        throw new FilesFolderRefusedError(
          "backup-target-disk",
          `${folder} is on the backup target's disk: the files and their backup would be lost together`,
        );
      }
    }
    // A folder the server can't read yet is checked again at the start that moves the files.
    const names = await this.#fs.list(folder).catch(() => undefined);
    if (names !== undefined && !isEmptyOrOurs(names)) {
      throw new FilesFolderRefusedError(
        "not-empty",
        `${folder} holds other files; choose an empty folder`,
      );
    }
    return stats.device;
  }

  async #keepWanted(wanted: FilesFolderState["wanted"]): Promise<FilesFolder> {
    writeFilesFolderState(this.#stateFile, { ...this.#state(), wanted });
    return this.current();
  }

  async #isWritable(folder: string): Promise<boolean> {
    try {
      await this.#fs.probeWrite(folder);
      return true;
    } catch {
      return false;
    }
  }

  #state(): FilesFolderState {
    return readFilesFolderState(this.#stateFile);
  }
}

/**
 * Whether the files folder in use is on its disk: the marker a move leaves in it is there. A disk
 * that isn't mounted leaves an empty mount point, which has none. The device number can't tell, as
 * it changes with the order the disks are found in at boot.
 */
export async function holdsFilesFolderMarker(fs: FilesFolderFs, folder: string): Promise<boolean> {
  try {
    return (await fs.list(folder)).includes(FILES_FOLDER_MARKER);
  } catch {
    return false;
  }
}

/** Whether a folder's names leave it free to become the files folder: none, or ours. */
export function isEmptyOrOurs(names: readonly string[]): boolean {
  return names.includes(FILES_FOLDER_MARKER) || names.every((name) => IGNORED_ENTRIES.has(name));
}

/** Whether one path is the other or inside it, either way round. */
function nested(a: string, b: string): boolean {
  return isWithin(a, b) || isWithin(b, a);
}

function isWithin(folder: string, path: string): boolean {
  const between = relative(folder, path);
  return (
    between === "" || (between !== ".." && !between.startsWith(`..${sep}`) && !isAbsolute(between))
  );
}

/** An absolute path without `.`, `..`, doubled or trailing separators, as the state keeps it. */
export function normaliseFolder(path: string): string {
  const normalised = normalize(path);
  return normalised.length > 1 && normalised.endsWith(sep) ? normalised.slice(0, -1) : normalised;
}

async function isFolder(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

export function codeOf(error: unknown): string {
  return error instanceof Error && "code" in error && typeof error.code === "string"
    ? error.code
    : "";
}
