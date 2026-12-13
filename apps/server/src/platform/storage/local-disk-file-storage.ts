import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { chmod, open, readdir, rename, rm, stat, unlink } from "node:fs/promises";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { and, eq, inArray } from "drizzle-orm";
import { isSnapshotHeld } from "../backups/backup-lock.ts";
import { systemClock, type Clock } from "../clock.ts";
import type { Database, Db } from "../database/open.ts";
import { fileDeletions, files } from "../database/schema.ts";
import type { Logger } from "../logger.ts";
import type { DataPaths } from "../paths.ts";
import {
  IncomingFileNotFoundError,
  IncomingOffsetMismatchError,
  type ByteRange,
  type FileStorage,
  type NewFileDetails,
  type SnapshotHold,
  type StartSweepResult,
  type StoredFile,
} from "./file-storage.ts";

/** Every file and incoming id is a random UUID; checked before it is joined into a path. */
export const STORED_FILE_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const INCOMING_FILE_MODE = 0o600;
const STORED_FILE_MODE = 0o444;

export interface LocalDiskFileStorageOptions {
  readonly database: Database;
  readonly paths: Pick<DataPaths, "files" | "filesIncoming">;
  readonly logger: Logger;
  readonly clock?: Clock;
  /**
   * Tests only: runs once a file is renamed into `files/`, before its row is committed, so a test
   * can stop there as a crash would.
   */
  readonly afterRename?: (fileId: string) => Promise<void>;
}

/**
 * The storage port on the local disk (docs/architecture/decisions/0017-write-once-storage-port.md):
 * files are written in `files-incoming/`, then fsynced, made read-only and renamed to
 * `files/<id>` before their row is committed, and unlinked only after their pending deletion is
 * committed and no snapshot holds the port: neither a hold taken in this process nor a backup lock
 * in phase `snapshot`, which the `backup` command, another process, takes.
 */
export class LocalDiskFileStorage implements FileStorage {
  readonly #database: Database;
  readonly #paths: Pick<DataPaths, "files" | "filesIncoming">;
  readonly #logger: Logger;
  readonly #clock: Clock;
  readonly #afterRename: ((fileId: string) => Promise<void>) | undefined;
  #snapshotHolds = 0;
  /** The running unlink passes, which answer how many files they unlinked. */
  #unlinking: Promise<number> | undefined;
  /** Set when an unlink is asked for during a pass, which then runs one more. */
  #unlinkAgain = false;
  #closed = false;

  constructor(options: LocalDiskFileStorageOptions) {
    this.#database = options.database;
    this.#paths = options.paths;
    this.#logger = options.logger;
    this.#clock = options.clock ?? systemClock;
    this.#afterRename = options.afterRename;
  }

  async startIncoming(): Promise<string> {
    const incomingId = randomUUID();
    const handle = await open(this.#incomingPath(incomingId), "wx", INCOMING_FILE_MODE);
    await handle.close();
    return incomingId;
  }

  async incomingSize(incomingId: string): Promise<number | undefined> {
    if (!isId(incomingId)) return undefined;
    try {
      return (await stat(this.#incomingPath(incomingId))).size;
    } catch (error) {
      if (isNotFound(error)) return undefined;
      throw error;
    }
  }

  async appendIncoming(incomingId: string, source: Readable, atOffset: number): Promise<number> {
    const size = await this.incomingSize(incomingId);
    if (size === undefined) throw new IncomingFileNotFoundError(incomingId);
    if (size !== atOffset) throw new IncomingOffsetMismatchError(size, atOffset);
    const path = this.#incomingPath(incomingId);
    await pipeline(source, createWriteStream(path, { flags: "r+", start: atOffset }));
    return (await stat(path)).size;
  }

  async discardIncoming(incomingId: string): Promise<void> {
    if (!isId(incomingId)) return;
    await rm(this.#incomingPath(incomingId), { force: true });
  }

  async commitIncoming(incomingId: string, details: NewFileDetails): Promise<StoredFile> {
    if (!isId(incomingId)) throw new IncomingFileNotFoundError(incomingId);
    const incomingPath = this.#incomingPath(incomingId);
    const size = await syncedSize(incomingPath, incomingId);
    await chmod(incomingPath, STORED_FILE_MODE);
    const file: StoredFile = { ...details, id: randomUUID(), size, createdAt: this.#clock.now() };
    const filePath = this.#filePath(file.id);
    await rename(incomingPath, filePath);
    await Promise.all([syncFolder(this.#paths.filesIncoming), syncFolder(this.#paths.files)]);
    await this.#afterRename?.(file.id);
    try {
      this.#database.db.transaction(
        (tx) => {
          tx.insert(files).values(file).run();
        },
        { behavior: "immediate" },
      );
    } catch (error) {
      // The start sweep removes the file if this unlink doesn't.
      await rm(filePath, { force: true }).catch((unlinkError: unknown) => {
        this.#logger.warn({ err: unlinkError, fileId: file.id }, "A file with no row stayed");
      });
      throw error;
    }
    return file;
  }

  async store(source: Readable, details: NewFileDetails): Promise<StoredFile> {
    const incomingId = await this.startIncoming();
    try {
      await this.appendIncoming(incomingId, source, 0);
      return await this.commitIncoming(incomingId, details);
    } catch (error) {
      await this.discardIncoming(incomingId);
      throw error;
    }
  }

  getFile(familyId: string, fileId: string): StoredFile | undefined {
    if (!isId(fileId)) return undefined;
    return this.#database.db
      .select()
      .from(files)
      .where(and(eq(files.id, fileId), eq(files.familyId, familyId)))
      .get();
  }

  async openRead(
    familyId: string,
    fileId: string,
    range?: ByteRange,
  ): Promise<Readable | undefined> {
    if (range !== undefined && !isByteRange(range)) {
      throw new RangeError(`Not a byte range: ${String(range.start)}-${String(range.end)}`);
    }
    if (this.getFile(familyId, fileId) === undefined) return undefined;
    // Opened here, so a file unlinked since its row was read answers nothing rather than a
    // stream that fails.
    try {
      const handle = await open(this.#filePath(fileId), "r");
      return handle.createReadStream(range === undefined ? {} : range);
    } catch (error) {
      if (isNotFound(error)) return undefined;
      throw error;
    }
  }

  deleteFile(familyId: string, fileId: string): boolean {
    const deleted = this.#database.db.transaction(
      (tx) => this.#recordDeletions(tx, familyId, [fileId]),
      { behavior: "immediate" },
    );
    if (deleted === 0) return false;
    void this.unlinkPending();
    return true;
  }

  recordDeletions(tx: Db, familyId: string, fileIds: readonly string[]): void {
    this.#recordDeletions(tx, familyId, fileIds);
  }

  async unlinkPending(): Promise<void> {
    await this.#unlinkPendingCounted();
  }

  takeSnapshotHold(): SnapshotHold {
    this.#snapshotHolds += 1;
    let released = false;
    return {
      release: () => {
        if (released) return;
        released = true;
        this.#snapshotHolds -= 1;
        if (this.#snapshotHolds === 0) void this.unlinkPending();
      },
    };
  }

  async startSweep(): Promise<StartSweepResult> {
    const incomingCleared = await this.#clearIncoming();
    const pendingUnlinked = await this.#unlinkPendingCounted();
    const orphansRemoved = await this.#removeOrphans();
    const result = { incomingCleared, pendingUnlinked, orphansRemoved };
    this.#logger.info(result, "The file storage was swept");
    return result;
  }

  async close(): Promise<void> {
    this.#closed = true;
    await this.#unlinking;
  }

  /** Deletes the family's rows of those files and adds their pending deletions; answers how many. */
  #recordDeletions(tx: Db, familyId: string, fileIds: readonly string[]): number {
    const ids = fileIds.filter(isId);
    if (ids.length === 0) return 0;
    const deleted = tx
      .delete(files)
      .where(and(eq(files.familyId, familyId), inArray(files.id, ids)))
      .returning({ fileId: files.id })
      .all();
    if (deleted.length === 0) return 0;
    const requestedAt = this.#clock.now();
    tx.insert(fileDeletions)
      .values(deleted.map(({ fileId }) => ({ fileId, familyId, requestedAt })))
      .run();
    return deleted.length;
  }

  /** At most one run of passes at a time; a call during one asks it for one more pass. */
  #unlinkPendingCounted(): Promise<number> {
    if (this.#closed) return Promise.resolve(0);
    if (this.#unlinking !== undefined) {
      this.#unlinkAgain = true;
      return this.#unlinking;
    }
    this.#unlinking = this.#runUnlinkPasses().finally(() => {
      this.#unlinking = undefined;
    });
    return this.#unlinking;
  }

  async #runUnlinkPasses(): Promise<number> {
    let unlinked = 0;
    do {
      this.#unlinkAgain = false;
      unlinked += await this.#unlinkPass();
    } while (this.#unlinkAgain && !this.#closed);
    return unlinked;
  }

  /** Never rejects, as it runs unawaited after a delete; what fails stays pending for the next. */
  async #unlinkPass(): Promise<number> {
    let unlinked = 0;
    try {
      const pending = this.#database.db
        .select({ fileId: fileDeletions.fileId })
        .from(fileDeletions)
        .all();
      for (const { fileId } of pending) {
        if (this.#snapshotHolds > 0 || isSnapshotHeld(this.#database.db, this.#clock.now())) break;
        if (await this.#unlinkFile(fileId)) {
          this.#database.db.delete(fileDeletions).where(eq(fileDeletions.fileId, fileId)).run();
          unlinked += 1;
        }
      }
    } catch (error) {
      this.#logger.error({ err: error }, "The pending file deletions could not be cleared");
    }
    return unlinked;
  }

  /** Answers whether the file is gone; one already gone counts. */
  async #unlinkFile(fileId: string): Promise<boolean> {
    // Not one of the port's ids, so no file of the port to unlink.
    if (!isId(fileId)) return true;
    try {
      await unlink(this.#filePath(fileId));
      return true;
    } catch (error) {
      if (isNotFound(error)) return true;
      this.#logger.error({ err: error, fileId }, "A deleted file could not be unlinked");
      return false;
    }
  }

  async #clearIncoming(): Promise<number> {
    const names = await readdir(this.#paths.filesIncoming);
    await Promise.all(
      names.map((name) =>
        rm(join(this.#paths.filesIncoming, name), { recursive: true, force: true }),
      ),
    );
    return names.length;
  }

  async #removeOrphans(): Promise<number> {
    const names = await readdir(this.#paths.files);
    const orphans = names.filter(
      (name) =>
        this.#database.db.select({ id: files.id }).from(files).where(eq(files.id, name)).get() ===
        undefined,
    );
    await Promise.all(
      orphans.map((name) => rm(join(this.#paths.files, name), { recursive: true, force: true })),
    );
    return orphans.length;
  }

  #incomingPath(incomingId: string): string {
    return join(this.#paths.filesIncoming, incomingId);
  }

  #filePath(fileId: string): string {
    return join(this.#paths.files, fileId);
  }
}

function isId(id: string): boolean {
  return STORED_FILE_ID_PATTERN.test(id);
}

/** Whole byte offsets, the end at or after the start, which a read stream takes as they are. */
function isByteRange({ start, end }: ByteRange): boolean {
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && end >= start;
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/** Flushes the file to disk and answers its size there, never the caller's. */
async function syncedSize(path: string, incomingId: string): Promise<number> {
  let handle;
  try {
    handle = await open(path, "r");
  } catch (error) {
    if (isNotFound(error)) throw new IncomingFileNotFoundError(incomingId);
    throw error;
  }
  try {
    await handle.sync();
    return (await handle.stat()).size;
  } finally {
    await handle.close();
  }
}

/** Makes a rename into or out of the folder survive a power loss. */
async function syncFolder(folder: string): Promise<void> {
  const handle = await open(folder, "r");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}
