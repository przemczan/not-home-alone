import { chmodSync, closeSync, openSync, rmSync, statSync } from "node:fs";
import { chmod, open, rm, stat } from "node:fs/promises";
import { PRIVATE_FILE_MODE } from "../backups/layout.ts";
import { copyFileWhole, copyFileWholeSync } from "../storage/copy-file-whole.ts";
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
    await copyFileWhole(copy.workFile, copy.target, PRIVATE_FILE_MODE);
    return await makePrivate(copy.target);
  } finally {
    await rm(copy.workFile, { force: true });
  }
}

/** {@link copyDatabase}, synchronously, for the pre-migration copy taken before the server listens. */
export function copyDatabaseSync(sqlite: Sqlite, copy: DatabaseCopy): number {
  try {
    createPrivateFileSync(copy.workFile);
    vacuumInto(sqlite, copy.workFile);
    copyFileWholeSync(copy.workFile, copy.target, PRIVATE_FILE_MODE);
    return makePrivateSync(copy.target);
  } finally {
    rmSync(copy.workFile, { force: true });
  }
}

function vacuumInto(sqlite: Sqlite, file: string): void {
  sqlite.exec(`VACUUM INTO '${file.replaceAll("'", "''")}'`);
}

// Each file is created private (failing if it exists), so no copy is ever readable by others; the
// chmod undoes the umask, and a file it fails on doesn't stay.

async function createPrivateFile(file: string): Promise<void> {
  const created = await open(file, "wx", PRIVATE_FILE_MODE);
  await created.close();
  await makePrivate(file);
}

function createPrivateFileSync(file: string): void {
  closeSync(openSync(file, "wx", PRIVATE_FILE_MODE));
  makePrivateSync(file);
}

/** Answers the file's size. */
async function makePrivate(file: string): Promise<number> {
  try {
    await chmod(file, PRIVATE_FILE_MODE);
    return (await stat(file)).size;
  } catch (error) {
    await rm(file, { force: true });
    throw error;
  }
}

function makePrivateSync(file: string): number {
  try {
    chmodSync(file, PRIVATE_FILE_MODE);
    return statSync(file).size;
  } catch (error) {
    rmSync(file, { force: true });
    throw error;
  }
}
