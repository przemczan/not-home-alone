import type { Readable } from "node:stream";
import type { Db } from "../database/open.ts";

/**
 * A stored file's details. The file never changes once stored, so its `id` names one content for
 * good (docs/architecture/decisions/0017-write-once-storage-port.md).
 */
export interface StoredFile {
  readonly id: string;
  readonly familyId: string;
  /** The name the member gave it, such as `receipt.pdf`. */
  readonly name: string;
  readonly mediaType: string;
  /** Bytes, as read from the file on disk. */
  readonly size: number;
  readonly ownerMemberId: string;
  readonly createdAt: Date;
}

/** What the caller tells of a new file; its size the port reads from the file itself. */
export interface NewFileDetails {
  readonly familyId: string;
  readonly ownerMemberId: string;
  readonly name: string;
  readonly mediaType: string;
}

/** Bytes `start` to `end`, both inclusive, as an HTTP `Range` names them. */
export interface ByteRange {
  readonly start: number;
  readonly end: number;
}

/** Keeps pending unlinks waiting while a snapshot is taken; released once it is done. */
export interface SnapshotHold {
  /** Ends the hold; a second call does nothing. */
  release(): void;
}

/** What the start sweep removed. */
export interface StartSweepResult {
  /** Unfinished files cleared from `files-incoming/`. */
  readonly incomingCleared: number;
  /** Pending deletions whose files were unlinked. */
  readonly pendingUnlinked: number;
  /** Files in `files/` with no row, left by a crash between the rename and the commit. */
  readonly orphansRemoved: number;
}

/** Thrown when an append doesn't start where the incoming file ends. */
export class IncomingOffsetMismatchError extends Error {
  override readonly name = "IncomingOffsetMismatchError";
  readonly expectedOffset: number;

  constructor(expectedOffset: number, givenOffset: number) {
    super(`The incoming file ends at ${String(expectedOffset)}, not at ${String(givenOffset)}`);
    this.expectedOffset = expectedOffset;
  }
}

/** Thrown for an incoming file that doesn't exist, or was already committed or discarded. */
export class IncomingFileNotFoundError extends Error {
  override readonly name = "IncomingFileNotFoundError";

  constructor(incomingId: string) {
    super(`No incoming file ${incomingId}`);
  }
}

/**
 * The storage port (docs/architecture/decisions/0008-file-storage.md, 0017): the only way modules
 * and the platform store, read and delete files. Files are written once, read by their family
 * alone (0010), and unlinked only after their row is gone and no snapshot holds the port.
 */
export interface FileStorage {
  /** Starts an empty incoming file, which uploads append to across requests; answers its id. */
  startIncoming(): Promise<string>;
  /** The incoming file's size so far, or `undefined` when there is none with that id. */
  incomingSize(incomingId: string): Promise<number | undefined>;
  /**
   * Streams `source` onto the end of the incoming file, which must end at `atOffset`
   * ({@link IncomingOffsetMismatchError} otherwise); answers its new size.
   */
  appendIncoming(incomingId: string, source: Readable, atOffset: number): Promise<number>;
  /** Removes an incoming file; one already gone is fine. */
  discardIncoming(incomingId: string): Promise<void>;
  /** Makes the incoming file a stored file, read-only and with its row, and answers its details. */
  commitIncoming(incomingId: string, details: NewFileDetails): Promise<StoredFile>;
  /** Stores a whole file in one go: starts, appends and commits it. */
  store(source: Readable, details: NewFileDetails): Promise<StoredFile>;

  /** The file's details, or `undefined` when the family has no such file. */
  getFile(familyId: string, fileId: string): StoredFile | undefined;
  /**
   * The file's bytes, or the range of them, or `undefined` when the family has no such file;
   * throws a `RangeError` for a range that isn't one, such as an end before its start.
   */
  openRead(familyId: string, fileId: string, range?: ByteRange): Promise<Readable | undefined>;

  /**
   * Deletes the family's file: its row goes and a pending deletion is added in one transaction,
   * and the file is unlinked later. Answers whether there was such a file.
   */
  deleteFile(familyId: string, fileId: string): boolean;
  /**
   * The same as {@link deleteFile} on the caller's open transaction, such as a module's data
   * handler's; the caller calls {@link unlinkPending} once it commits.
   */
  recordDeletions(tx: Db, familyId: string, fileIds: readonly string[]): void;
  /** Unlinks the pending deletions' files, unless a snapshot holds the port. */
  unlinkPending(): Promise<void>;

  /** Holds pending unlinks while a snapshot is taken; the last release lets them go on. */
  takeSnapshotHold(): SnapshotHold;
  /**
   * Run once at start, before serving: clears `files-incoming/`, unlinks pending deletions and
   * removes files with no row, after a crash or a restore alike.
   */
  startSweep(): Promise<StartSweepResult>;
  /** Waits for a running unlink pass; the port takes no more work after. */
  close(): Promise<void>;
}
