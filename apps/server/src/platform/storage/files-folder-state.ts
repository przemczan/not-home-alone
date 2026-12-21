import { closeSync, fsyncSync, openSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";

/**
 * The files folder the server uses and the one the admin chose for the next start
 * (docs/architecture/decisions/0008-file-storage.md). Kept in a file of the data folder, not in the
 * database: the server needs the files folder before it opens the database, as the snapshot taken
 * before migrating goes into its `backups/`, and a restore of the database leaves it as it is.
 */
export interface FilesFolderState {
  /**
   * The files folder in use, as an absolute, normalised path; null for `DATA_DIR`. It holds the
   * files folder marker, which says its disk is mounted.
   */
  readonly inUse: string | null;
  /** The folder the next start moves the files to; null when none is pending. */
  readonly wanted: FolderOnDisk | null;
  /** A files folder a finished move left behind, which the next start empties. */
  readonly leftover: string | null;
}

export interface FolderOnDisk {
  /** An absolute, normalised path. */
  readonly folder: string;
  /**
   * The device the folder was on when chosen: on another one at the start that moves the files,
   * the disk isn't mounted and its empty mount point is on the server's own disk.
   */
  readonly device: number;
}

export const NO_FILES_FOLDER_STATE: FilesFolderState = {
  inUse: null,
  wanted: null,
  leftover: null,
};

const folderOnDiskSchema = z.strictObject({ folder: z.string(), device: z.number() });

const stateSchema = z.strictObject({
  inUse: z.string().nullable(),
  wanted: folderOnDiskSchema.nullable(),
  leftover: z.string().nullable(),
});

const OWNER_ONLY = 0o600;

/** Thrown when the state file can't be read as one; it is written whole, so only a hand edit does. */
export class FilesFolderStateError extends Error {
  override readonly name = "FilesFolderStateError";
}

/** The state in `file`; {@link NO_FILES_FOLDER_STATE} when there is none yet. */
export function readFilesFolderState(file: string): FilesFolderState {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return NO_FILES_FOLDER_STATE;
    }
    throw error;
  }
  try {
    return stateSchema.parse(JSON.parse(text));
  } catch (error) {
    throw new FilesFolderStateError(`${file} isn't a valid files folder state`, { cause: error });
  }
}

/** Writes the state whole: a new file beside it, synced, renamed over it, the folder synced. */
export function writeFilesFolderState(file: string, state: FilesFolderState): void {
  const temporary = join(dirname(file), `.files-folder-${String(process.pid)}.json`);
  writeFileSync(temporary, `${JSON.stringify(state, undefined, 2)}\n`, {
    mode: OWNER_ONLY,
    flush: true,
  });
  renameSync(temporary, file);
  const folder = openSync(dirname(file), "r");
  try {
    fsyncSync(folder);
  } finally {
    closeSync(folder);
  }
}

/** The files folder in use: the chosen one, or the data folder. */
export function filesRootOf(state: FilesFolderState, dataFolder: string): string {
  return state.inUse ?? dataFolder;
}
