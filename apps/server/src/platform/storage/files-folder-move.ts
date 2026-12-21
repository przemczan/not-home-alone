import { randomUUID } from "node:crypto";
import { link, lstat, mkdir, open, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { FilesFolderProblem } from "@nothomealone/contracts";
import { INCOMING_PREFIX, RESTORE_STAGING_PREFIX } from "../backups/layout.ts";
import type { Logger } from "../logger.ts";
import { copyFileWhole } from "./copy-file-whole.ts";
import {
  codeOf,
  FILES_FOLDER_MARKER,
  holdsFilesFolderMarker,
  isEmptyOrOurs,
  nodeFilesFolderFs,
  normaliseFolder,
  type FilesFolderFs,
} from "./files-folder.ts";
import {
  filesRootOf,
  readFilesFolderState,
  writeFilesFolderState,
  type FilesFolderState,
  type FolderOnDisk,
} from "./files-folder-state.ts";

/**
 * What a files folder holds that a move carries (docs/architecture/decisions/0008-file-storage.md).
 * `files-incoming/` stays behind: the start sweep empties it anyway.
 */
const MOVED_FOLDERS = ["files", "backups"] as const;
/** Where a file copied across disks is written whole before it is renamed into place. */
const MOVING_FOLDER = ".moving";
/** What a move leaves in the old files folder until it is emptied. */
const LEFT_BEHIND = ["files", "files-incoming", "backups", MOVING_FOLDER, FILES_FOLDER_MARKER];
const PRIVATE_FOLDER_MODE = 0o700;
const PROGRESS_EVERY_MS = 10_000;

/** The files folder in use lacks the marker a move left in it: its disk isn't mounted. */
export class FilesFolderNotMountedError extends Error {
  override readonly name = "FilesFolderNotMountedError";

  constructor(folder: string) {
    super(
      `The files folder ${folder} is missing or isn't the one the files were moved to (it has no ${FILES_FOLDER_MARKER}): mount its disk, or move the files back with files-folder --data-folder once it is`,
    );
  }
}

export interface FilesFolderStartDependencies {
  /** `DATA_DIR`. */
  readonly dataFolder: string;
  /** The state file (`DataPaths.filesFolderState`). */
  readonly stateFile: string;
  readonly logger: Logger;
  /**
   * The calls that decide where the files go: which disk a folder is on, whether the server can
   * write it, what it holds and its free space. The node one when left out; tests fake other
   * disks, unmounted ones and folders the server can't write with it, even as root.
   */
  readonly fs?: FilesFolderFs;
}

/** The files folder this start serves from, and why the wanted one couldn't be moved to. */
export interface FilesFolderStart {
  readonly filesRoot: string;
  readonly problem: FilesFolderProblem | null;
}

/**
 * Settles the files folder at start, under the data volume's lock and before anything reads the
 * files: empties a folder an earlier move left, then moves the files and their snapshots to the
 * folder the admin chose, if any. The move links each file when both folders share a disk, or
 * copies it whole (written beside, synced, renamed into place) when they don't, keeping the
 * snapshots' links to one another. It switches to the new folder only once everything is across,
 * then empties the old one: stopped midway, the old folder is still whole and the next start goes
 * on. A wanted folder that can't be used never fails the start: the files stay where they are and
 * {@link FilesFolderStart.problem} says why. Throws {@link FilesFolderNotMountedError} when the
 * folder in use isn't on its disk, as serving from its empty mount point would lose the files.
 */
export async function settleFilesFolder(
  dependencies: FilesFolderStartDependencies,
): Promise<FilesFolderStart> {
  const { stateFile, logger } = dependencies;
  const dataFolder = normaliseFolder(dependencies.dataFolder);
  const fs = dependencies.fs ?? nodeFilesFolderFs;
  let state = readFilesFolderState(stateFile);
  if (state.leftover !== null) state = await emptyLeftover(dependencies, dataFolder, state);
  const current = filesRootOf(state, dataFolder);
  if (state.inUse !== null && !(await holdsFilesFolderMarker(fs, state.inUse))) {
    throw new FilesFolderNotMountedError(state.inUse);
  }
  if (state.wanted === null) return { filesRoot: current, problem: null };
  // Only a hand-edited state wants the folder in use: there is nothing to move.
  if (state.wanted.folder === current) {
    writeFilesFolderState(stateFile, { ...state, wanted: null });
    return { filesRoot: current, problem: null };
  }

  const wanted = state.wanted;
  const problem = await problemWith(fs, wanted, dataFolder);
  if (problem !== undefined) {
    logger.warn(
      { folder: wanted.folder, problem },
      "The files stay where they are: the chosen files folder can't be used",
    );
    return { filesRoot: current, problem };
  }
  try {
    await moveFiles(current, wanted.folder, {
      markTarget: wanted.folder !== dataFolder,
      fs,
      logger,
    });
  } catch (error) {
    const outOfSpace = isOutOfSpace(error);
    logger.error(
      { err: error, from: current, to: wanted.folder },
      "Moving the files stopped; they stay where they are, and the next start goes on",
    );
    return { filesRoot: current, problem: outOfSpace ? "out-of-space" : "move-failed" };
  }
  state = {
    inUse: wanted.folder === dataFolder ? null : wanted.folder,
    wanted: null,
    leftover: current,
  };
  writeFilesFolderState(stateFile, state);
  logger.info({ from: current, to: wanted.folder }, "Moved the files to the chosen files folder");
  await emptyLeftover(dependencies, dataFolder, state);
  return { filesRoot: wanted.folder, problem: null };
}

/** Why the wanted folder can't take the files now; undefined when it can. */
async function problemWith(
  fs: FilesFolderFs,
  wanted: FolderOnDisk,
  dataFolder: string,
): Promise<FilesFolderProblem | undefined> {
  let device: number;
  try {
    const stats = await fs.stat(wanted.folder);
    if (!stats.isDirectory) return "missing";
    device = stats.device;
  } catch {
    return "missing";
  }
  if (device !== wanted.device) return "not-mounted";
  let names: readonly string[];
  try {
    await fs.probeWrite(wanted.folder);
    names = await fs.list(wanted.folder);
  } catch {
    return "not-writable";
  }
  // The data folder holds the database; only another folder must be empty or ours.
  if (wanted.folder !== dataFolder && !isEmptyOrOurs(names)) return "not-empty";
  return undefined;
}

interface MoveOptions {
  /** Whether to leave {@link FILES_FOLDER_MARKER} in the target: not in the data folder. */
  readonly markTarget: boolean;
  readonly fs: FilesFolderFs;
  readonly logger: Logger;
}

/** Carries `files/` and `backups/` from one files folder to the other; the old stays whole. */
async function moveFiles(from: string, to: string, options: MoveOptions): Promise<void> {
  const { fs, logger } = options;
  // One disk isn't enough: the server's sandbox mounts each folder it may write on its own.
  const sameDisk = await fs.canLink(from, to);
  if (!sameDisk) await checkRoom(fs, from, to);
  if (options.markTarget) await writeFile(join(to, FILES_FOLDER_MARKER), "", { flush: true });
  const modes = new TargetModes(fs, to, await fs.isSmbShare(to), logger);
  const moving = join(to, MOVING_FOLDER);
  await rm(moving, { recursive: true, force: true });
  await makePrivateFolder(moving, modes);
  const progress = new MoveProgress(logger, from, to);
  const carried = new Map<string, string>();
  for (const name of MOVED_FOLDERS) {
    const context = { sameDisk, moving, carried, modes, progress };
    await carryFolder(join(from, name), join(to, name), context);
  }
  await rm(moving, { recursive: true, force: true });
  await syncFolder(to);
  progress.done();
}

interface CarryContext {
  readonly sameDisk: boolean;
  /** A folder on the target's disk, for copies being written. */
  readonly moving: string;
  /** Each source file's inode, by `dev:ino`, and where it was carried: its links stay links. */
  readonly carried: Map<string, string>;
  readonly modes: TargetModes;
  readonly progress: MoveProgress;
}

async function carryFolder(source: string, target: string, context: CarryContext): Promise<void> {
  let entries;
  try {
    entries = await readdir(source, { withFileTypes: true });
  } catch (error) {
    if (codeOf(error) === "ENOENT") return;
    throw error;
  }
  await makePrivateFolder(target, context.modes);
  for (const entry of entries) {
    if (isDeadWork(entry.name)) continue;
    const from = join(source, entry.name);
    const to = join(target, entry.name);
    if (entry.isDirectory()) await carryFolder(from, to, context);
    else if (entry.isFile()) await carryFile(from, to, context);
  }
  await syncFolder(target);
}

/**
 * Links or copies one file. One already in place from a stopped move is whole, as a copy is
 * renamed in only once synced; files are written once, so the same name holds the same bytes.
 */
async function carryFile(from: string, to: string, context: CarryContext): Promise<void> {
  const source = await lstat(from);
  const inode = `${String(source.dev)}:${String(source.ino)}`;
  const placed = await sizeOf(to);
  if (placed === source.size) {
    context.carried.set(inode, to);
    context.progress.count(0);
    return;
  }
  if (placed !== undefined) await rm(to);
  const linkFrom = context.carried.get(inode) ?? (context.sameDisk ? from : undefined);
  if (linkFrom !== undefined) {
    await link(linkFrom, to);
    context.progress.count(0);
  } else {
    const copy = join(context.moving, randomUUID());
    const mode = source.mode & 0o777;
    // Created with its mode through the umask, so it is never looser than the source's, then set
    // exactly; a write-protected mode still lets the copy write the file it opened.
    await copyFileWhole(from, copy, mode);
    await context.modes.set(copy, mode);
    await rename(copy, to);
    context.progress.count(source.size);
  }
  context.carried.set(inode, to);
}

/**
 * Refuses a move the target disk has no room for: each file once, however many links it has, and
 * none a stopped move already put in place.
 */
async function checkRoom(fs: FilesFolderFs, from: string, to: string): Promise<void> {
  const seen = new Set<string>();
  let needed = 0;
  const add = async (source: string, target: string): Promise<void> => {
    let entries;
    try {
      entries = await readdir(source, { withFileTypes: true });
    } catch (error) {
      if (codeOf(error) === "ENOENT") return;
      throw error;
    }
    for (const entry of entries) {
      if (isDeadWork(entry.name)) continue;
      const path = join(source, entry.name);
      if (entry.isDirectory()) await add(path, join(target, entry.name));
      else if (entry.isFile()) {
        const stats = await lstat(path);
        const inode = `${String(stats.dev)}:${String(stats.ino)}`;
        if (seen.has(inode)) continue;
        seen.add(inode);
        if ((await sizeOf(join(target, entry.name))) !== stats.size) needed += stats.size;
      }
    }
  };
  for (const name of MOVED_FOLDERS) await add(join(from, name), join(to, name));
  const free = await fs.freeBytes(to);
  if (free < needed) {
    throw Object.assign(
      new Error(`${to} has ${String(free)} bytes free, and the files need ${String(needed)}`),
      { code: "ENOSPC" },
    );
  }
}

/** Empties the folder a finished move left; a failure is logged and tried again next start. */
async function emptyLeftover(
  dependencies: FilesFolderStartDependencies,
  dataFolder: string,
  state: FilesFolderState,
): Promise<FilesFolderState> {
  const { stateFile, logger } = dependencies;
  const leftover = state.leftover;
  if (leftover === null) return state;
  // Never the folder in use: a hand-edited state can't make a start empty it.
  if (normaliseFolder(leftover) === filesRootOf(state, dataFolder)) {
    return keepState(stateFile, { ...state, leftover: null });
  }
  try {
    for (const name of LEFT_BEHIND) {
      await rm(join(leftover, name), { recursive: true, force: true });
    }
  } catch (error) {
    logger.warn({ err: error, folder: leftover }, "The old files folder couldn't be emptied yet");
    return state;
  }
  logger.info({ folder: leftover }, "Emptied the old files folder");
  return keepState(stateFile, { ...state, leftover: null });
}

function keepState(stateFile: string, state: FilesFolderState): FilesFolderState {
  writeFilesFolderState(stateFile, state);
  return state;
}

/**
 * Sets modes in the target files folder. A CIFS/SMB share's mount options (uid, file_mode,
 * dir_mode) decide its modes and may refuse a chmod: there a refused one is warned of once per move
 * and let be. Anywhere else it stops the move.
 */
class TargetModes {
  readonly #fs: FilesFolderFs;
  readonly #folder: string;
  readonly #onSmbShare: boolean;
  readonly #logger: Logger;
  #warned = false;

  constructor(fs: FilesFolderFs, folder: string, onSmbShare: boolean, logger: Logger) {
    this.#fs = fs;
    this.#folder = folder;
    this.#onSmbShare = onSmbShare;
    this.#logger = logger;
  }

  async set(path: string, mode: number): Promise<void> {
    try {
      await this.#fs.setMode(path, mode);
    } catch (error) {
      if (!this.#onSmbShare || codeOf(error) !== "EPERM") throw error;
      if (this.#warned) return;
      this.#warned = true;
      this.#logger.warn(
        { folder: this.#folder },
        "The chosen files folder is on a CIFS/SMB share that refuses to change modes: its mount options (uid, file_mode, dir_mode) decide who can read the files",
      );
    }
  }
}

/** Logs how far a move is, at most every 10 seconds, as a copy across disks can take long. */
class MoveProgress {
  readonly #logger: Logger;
  readonly #from: string;
  readonly #to: string;
  #files = 0;
  #copiedBytes = 0;
  #loggedAt = Date.now();

  constructor(logger: Logger, from: string, to: string) {
    this.#logger = logger;
    this.#from = from;
    this.#to = to;
    logger.info({ from, to }, "Moving the files to the chosen files folder");
  }

  count(copiedBytes: number): void {
    this.#files += 1;
    this.#copiedBytes += copiedBytes;
    if (Date.now() - this.#loggedAt < PROGRESS_EVERY_MS) return;
    this.#loggedAt = Date.now();
    this.#log("Moving the files");
  }

  done(): void {
    this.#log("Every file is in the chosen files folder");
  }

  #log(message: string): void {
    this.#logger.info(
      { from: this.#from, to: this.#to, files: this.#files, copiedBytes: this.#copiedBytes },
      message,
    );
  }
}

/** A dead snapshot run's or restore's folder: nothing to keep. */
function isDeadWork(name: string): boolean {
  return name.startsWith(INCOMING_PREFIX) || name.startsWith(RESTORE_STAGING_PREFIX);
}

async function sizeOf(path: string): Promise<number | undefined> {
  try {
    return (await lstat(path)).size;
  } catch (error) {
    // Nothing there, or a file where a folder of the path goes, which carrying the folder refuses.
    if (codeOf(error) === "ENOENT" || codeOf(error) === "ENOTDIR") return undefined;
    throw error;
  }
}

function isOutOfSpace(error: unknown): boolean {
  const code = codeOf(error);
  return code === "ENOSPC" || code === "EDQUOT";
}

async function makePrivateFolder(folder: string, modes: TargetModes): Promise<void> {
  await mkdir(folder, { recursive: true, mode: PRIVATE_FOLDER_MODE });
  // mkdir's mode goes through the umask; the chmod sets it exactly.
  await modes.set(folder, PRIVATE_FOLDER_MODE);
}

async function syncFolder(folder: string): Promise<void> {
  const handle = await open(folder, "r");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}
