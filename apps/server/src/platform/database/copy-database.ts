import {
  chmodSync,
  closeSync,
  copyFileSync,
  fstatSync,
  fsyncSync,
  openSync,
  rmSync,
} from "node:fs";
import { chmod, copyFile, open, rm } from "node:fs/promises";
import { PRIVATE_FILE_MODE } from "../backups/layout.ts";
import type { Sqlite } from "./open.ts";

/**
 * Where a database copy is made and where it goes. SQLite writes only `workFile`, in the data
 * folder's local `snapshot-work/`: it needs working file locks on the file it writes, which a
 * network share such as CIFS doesn't give, and the files folder holding `target` may be one
 * (docs/installation/updates-and-backups.md#backups).
 */
export interface DatabaseCopy {
  readonly workFile: string;
  readonly target: string;
}

/**
 * Copies the database consistently with `VACUUM INTO` the work file, then copies that into the
 * target as a plain file, private and synced; answers its size. The work file is removed whatever
 * happens; a failure leaves no target behind, and an existing target fails it untouched.
 */
export async function copyDatabase(sqlite: Sqlite, copy: DatabaseCopy): Promise<number> {
  try {
    await createPrivateFile(copy.workFile);
    vacuumInto(sqlite, copy.workFile);
    await createPrivateFile(copy.target);
    try {
      await copyFile(copy.workFile, copy.target);
      return await syncFile(copy.target);
    } catch (error) {
      await rm(copy.target, { force: true });
      throw error;
    }
  } finally {
    await rm(copy.workFile, { force: true });
  }
}

/** {@link copyDatabase}, synchronously, for the pre-migration copy taken before the server listens. */
export function copyDatabaseSync(sqlite: Sqlite, copy: DatabaseCopy): number {
  try {
    createPrivateFileSync(copy.workFile);
    vacuumInto(sqlite, copy.workFile);
    createPrivateFileSync(copy.target);
    try {
      copyFileSync(copy.workFile, copy.target);
      return syncFileSync(copy.target);
    } catch (error) {
      rmSync(copy.target, { force: true });
      throw error;
    }
  } finally {
    rmSync(copy.workFile, { force: true });
  }
}

function vacuumInto(sqlite: Sqlite, file: string): void {
  sqlite.exec(`VACUUM INTO '${file.replaceAll("'", "''")}'`);
}

// Each file is created empty and private first (failing if it exists), so no copy is ever
// readable by others; the chmod undoes the umask, and a file it fails on doesn't stay.

async function createPrivateFile(file: string): Promise<void> {
  const created = await open(file, "wx", PRIVATE_FILE_MODE);
  await created.close();
  try {
    await chmod(file, PRIVATE_FILE_MODE);
  } catch (error) {
    await rm(file, { force: true });
    throw error;
  }
}

function createPrivateFileSync(file: string): void {
  closeSync(openSync(file, "wx", PRIVATE_FILE_MODE));
  try {
    chmodSync(file, PRIVATE_FILE_MODE);
  } catch (error) {
    rmSync(file, { force: true });
    throw error;
  }
}

/** Makes the file's content survive a power loss; answers its size. */
async function syncFile(file: string): Promise<number> {
  const handle = await open(file, "r");
  try {
    await handle.sync();
    return (await handle.stat()).size;
  } finally {
    await handle.close();
  }
}

function syncFileSync(file: string): number {
  const descriptor = openSync(file, "r");
  try {
    fsyncSync(descriptor);
    return fstatSync(descriptor).size;
  } finally {
    closeSync(descriptor);
  }
}
