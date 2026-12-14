import { randomUUID } from "node:crypto";
import { pipeline, Transform, type Readable, type TransformCallback } from "node:stream";
import { MIB, problemTypes, UPLOADS_PATH } from "@nothomealone/contracts";
import type { Clock } from "../../clock.ts";
import { HttpProblem } from "../../http/problems.ts";
import type { RateLimiter } from "../../http/rate-limit.ts";
import type { Logger } from "../../logger.ts";
import type { FileSettings } from "../file-settings.ts";
import type { FileStorage } from "../file-storage.ts";
import type { FreeSpace } from "../free-space.ts";
import type { FreeSpaceWatch } from "../free-space-watch.ts";
import {
  InvalidUploadMetadataError,
  parseUploadMetadata,
  type UploadMetadata,
} from "./upload-metadata.ts";
import type { UploadRecord, UploadRecords } from "./upload-records.ts";

/** How long an upload may take from its start before it is forgotten. */
export const UPLOAD_LIFETIME_MS = 24 * 60 * 60 * 1000;

/** At most 60 uploads started per member in any 10 minutes. */
export const UPLOAD_CREATION_LIMIT = { limit: 60, windowMs: 10 * 60 * 1000 } as const;

export interface TusUploadsDependencies {
  readonly files: FileStorage;
  readonly records: UploadRecords;
  readonly settings: FileSettings;
  readonly freeSpace: FreeSpace;
  /** Checked on an upload refused for the reserve, so admins hear at once of low space. */
  readonly freeSpaceWatch: Pick<FreeSpaceWatch, "check">;
  readonly clock: Clock;
  /** Counts each member's started uploads, by member id. */
  readonly creationLimiter: RateLimiter;
  readonly familyId: string;
  readonly logger: Logger;
}

/** A started upload. */
export interface CreatedUpload {
  /** Where the client sends the upload's bytes. */
  readonly location: string;
  readonly expiresAt: Date;
}

/** Where an upload stands. */
export interface UploadStatus {
  readonly offset: number;
  readonly length: number;
  readonly expiresAt: Date;
  /** The stored file's id, once the upload is finished. */
  readonly fileId: string | undefined;
}

export interface UploadChunk {
  /** Where the chunk starts, as the client says. */
  readonly offset: number;
  /** The chunk's size, when the client declared one. */
  readonly contentLength: number | undefined;
  /** The request's body, unread. */
  readonly body: Readable;
}

/** The PATCH writing to an upload now, which a newer PATCH to it ends first. */
interface RunningAppend {
  readonly body: Readable;
  readonly finished: Promise<void>;
}

/** Thrown by {@link ByteCap} when the body is longer than the upload has room for. */
class UploadOverflowError extends Error {
  override readonly name = "UploadOverflowError";
}

/** Passes at most `maxBytes` bytes on and fails the stream past them: a client's word isn't trusted. */
class ByteCap extends Transform {
  #remaining: number;

  constructor(maxBytes: number) {
    super();
    this.#remaining = maxBytes;
  }

  override _transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback): void {
    this.#remaining -= chunk.length;
    if (this.#remaining < 0) callback(new UploadOverflowError("The body is longer than declared"));
    else callback(null, chunk);
  }
}

/**
 * Members' resumable uploads over tus 1.0.0 (core, creation, termination, expiration): each streams
 * into an incoming file of the storage port, which becomes a write-once file once it holds the
 * declared length (docs/architecture/decisions/0008-file-storage.md). The size limit and free-space
 * reserve are read on every request (docs/chat/decisions/0003-file-size-and-free-space-reserve.md).
 */
export class TusUploads {
  readonly #files: FileStorage;
  readonly #records: UploadRecords;
  readonly #settings: FileSettings;
  readonly #freeSpace: FreeSpace;
  readonly #freeSpaceWatch: Pick<FreeSpaceWatch, "check">;
  readonly #clock: Clock;
  readonly #creationLimiter: RateLimiter;
  readonly #familyId: string;
  readonly #logger: Logger;
  /** By upload id. */
  readonly #running = new Map<string, RunningAppend>();

  constructor(dependencies: TusUploadsDependencies) {
    this.#files = dependencies.files;
    this.#records = dependencies.records;
    this.#settings = dependencies.settings;
    this.#freeSpace = dependencies.freeSpace;
    this.#freeSpaceWatch = dependencies.freeSpaceWatch;
    this.#clock = dependencies.clock;
    this.#creationLimiter = dependencies.creationLimiter;
    this.#familyId = dependencies.familyId;
    this.#logger = dependencies.logger;
  }

  /**
   * Forgets every unfinished upload: run at start, after the storage's start sweep emptied
   * `files-incoming/`. Their ids then answer 404, and tus clients start a new upload.
   */
  forgetUnfinished(): number {
    return this.#records.removeUnfinished();
  }

  async create(
    memberId: string,
    uploadLength: number,
    metadata: string | undefined,
  ): Promise<CreatedUpload> {
    this.#creationLimiter.assertAllowed(
      memberId,
      "Too many uploads started in a short time. Try again later.",
    );
    this.#creationLimiter.record(memberId);
    const { sizeLimitBytes } = this.#settings.current();
    if (uploadLength > sizeLimitBytes) {
      throw new HttpProblem(413, problemTypes.uploadTooLarge, {
        detail: `Files can be at most ${formatMegabytes(sizeLimitBytes)} MB.`,
        // As tus names the limit; members can't read the file settings, so the web learns it here.
        headers: { "tus-max-size": String(sizeLimitBytes) },
      });
    }
    const details = metadataOf(metadata);
    await this.#assertRoomFor(uploadLength);

    const incomingId = await this.#files.startIncoming();
    const createdAt = this.#clock.now();
    const record: UploadRecord = {
      id: randomUUID(),
      memberId,
      incomingId,
      uploadLength,
      ...details,
      createdAt,
      expiresAt: new Date(createdAt.getTime() + UPLOAD_LIFETIME_MS),
      fileId: null,
      completedAt: null,
    };
    try {
      this.#records.add(record);
    } catch (error) {
      await this.#files.discardIncoming(incomingId);
      throw error;
    }
    return { location: `${UPLOADS_PATH}/${record.id}`, expiresAt: record.expiresAt };
  }

  async status(memberId: string, uploadId: string): Promise<UploadStatus> {
    let record = await this.#liveRecord(memberId, uploadId);
    if (record.fileId !== null) return statusOf(record, record.uploadLength);
    let offset = await this.#files.incomingSize(record.incomingId);
    if (offset === undefined) {
      // A running PATCH may be committing it now: its answer tells.
      await this.#running.get(uploadId)?.finished;
      record = await this.#liveRecord(memberId, uploadId);
      if (record.fileId !== null) return statusOf(record, record.uploadLength);
      offset = await this.#files.incomingSize(record.incomingId);
      if (offset === undefined) throw await this.#gone(record);
    }
    return statusOf(record, offset);
  }

  async append(memberId: string, uploadId: string, chunk: UploadChunk): Promise<UploadStatus> {
    // Checked before waiting for a running PATCH, so another member can't end someone's upload.
    await this.#liveRecord(memberId, uploadId);
    const release = await this.#takeOver(uploadId, chunk.body);
    try {
      return await this.#appendAlone(memberId, uploadId, chunk);
    } finally {
      release();
    }
  }

  async cancel(memberId: string, uploadId: string): Promise<void> {
    // Checked before ending a running PATCH, so another member can't end someone's upload.
    if (this.#records.findOwn(memberId, uploadId) === undefined) throw notFound();
    await this.#endRunning(uploadId);
    // Read again: the PATCH just ended may have finished the upload, or discarded it already.
    const record = this.#records.findOwn(memberId, uploadId);
    if (record === undefined) return;
    this.#records.remove(uploadId);
    // A finished upload's file stays: the module that uses it deletes it.
    if (record.fileId === null) await this.#files.discardIncoming(record.incomingId);
  }

  /**
   * Discards the incoming files of expired unfinished uploads, then forgets every expired upload
   * and deletes the files of finished ones no module claimed, such as files picked for a message
   * never sent.
   */
  async sweepExpired(): Promise<void> {
    const now = this.#clock.now();
    const running = new Set(this.#running.keys());
    for (const expired of this.#records.expiredUnfinished(now)) {
      if (!running.has(expired.id)) await this.#files.discardIncoming(expired.incomingId);
    }
    if (this.#records.removeExpired(now, running, this.#files) > 0)
      await this.#files.unlinkPending();
  }

  /**
   * Ends the PATCH running on the upload, if any, and waits for it: a phone that reconnected sends
   * a new PATCH before the server noticed the old connection dropped.
   */
  async #endRunning(uploadId: string): Promise<void> {
    for (
      let running = this.#running.get(uploadId);
      running;
      running = this.#running.get(uploadId)
    ) {
      running.body.destroy();
      await running.finished;
    }
  }

  /**
   * Ends the PATCH running on the upload and makes `body`'s PATCH the one running; answers how to
   * end its turn. The last check and the claim run with no await between them, so one PATCH at a
   * time writes to the upload even when several waited for the same one to end.
   */
  async #takeOver(uploadId: string, body: Readable): Promise<() => void> {
    while (this.#running.has(uploadId)) await this.#endRunning(uploadId);
    const { promise, resolve } = Promise.withResolvers<void>();
    this.#running.set(uploadId, { body, finished: promise });
    return () => {
      this.#running.delete(uploadId);
      resolve();
    };
  }

  async #appendAlone(
    memberId: string,
    uploadId: string,
    chunk: UploadChunk,
  ): Promise<UploadStatus> {
    const record = await this.#liveRecord(memberId, uploadId);
    if (record.fileId !== null) {
      if (chunk.offset === record.uploadLength) return statusOf(record, record.uploadLength);
      throw offsetMismatch(record.uploadLength, chunk.offset);
    }
    const size = await this.#files.incomingSize(record.incomingId);
    if (size === undefined) throw await this.#gone(record);
    if (chunk.offset !== size) throw offsetMismatch(size, chunk.offset);
    const room = record.uploadLength - size;
    if (chunk.contentLength !== undefined && chunk.contentLength > room) {
      throw await this.#discardTooLarge(record);
    }
    await this.#assertRoomFor(room);

    const newSize = await this.#write(record, chunk.body, size, room);
    if (newSize < record.uploadLength) return statusOf(record, newSize);
    const file = await this.#files.commitIncoming(record.incomingId, {
      familyId: this.#familyId,
      ownerMemberId: record.memberId,
      name: record.fileName,
      mediaType: record.mediaType,
    });
    this.#records.markFinished(record.id, file.id, this.#clock.now());
    return statusOf({ ...record, fileId: file.id }, newSize);
  }

  /** Streams the body onto the incoming file, never more than `room` bytes; answers its new size. */
  async #write(
    record: UploadRecord,
    body: Readable,
    offset: number,
    room: number,
  ): Promise<number> {
    const capped = new ByteCap(room);
    // The body's errors, such as a dropped connection, end `capped` and so the append.
    pipeline(body, capped, () => undefined);
    try {
      return await this.#files.appendIncoming(record.incomingId, capped, offset);
    } catch (error) {
      if (error instanceof UploadOverflowError) throw await this.#discardTooLarge(record);
      if (body.destroyed) {
        // The bytes written so far stay, and the client resumes after them.
        throw new HttpProblem(400, problemTypes.badRequest, {
          detail: "The upload's connection ended before its body did.",
        });
      }
      throw error;
    }
  }

  /** Refuses an upload that would take the free space under the reserve. */
  async #assertRoomFor(remainingBytes: number): Promise<void> {
    const { freeSpaceReserveBytes } = this.#settings.current();
    // Concurrent uploads each check against the same free space, so together they can go under the
    // reserve by their own sizes; the reserve is large enough to absorb that.
    if ((await this.#freeSpace.availableBytes()) - remainingBytes >= freeSpaceReserveBytes) return;
    // Not waited for: the refusal answers at once, the alert follows.
    this.#freeSpaceWatch.check().catch((error: unknown) => {
      this.#logger.error({ err: error }, "The free space check after a refused upload failed");
    });
    throw new HttpProblem(507, problemTypes.storageNearlyFull, {
      detail: "The storage is nearly full. Free some space or ask an admin to.",
    });
  }

  /** The member's upload, unless it is unknown or another member's (404) or expired (410). */
  async #liveRecord(memberId: string, uploadId: string): Promise<UploadRecord> {
    const record = this.#records.findOwn(memberId, uploadId);
    if (record === undefined) throw notFound();
    if (record.expiresAt.getTime() <= this.#clock.now().getTime() && !this.#running.has(uploadId)) {
      throw await this.#gone(record);
    }
    return record;
  }

  /** Forgets an upload that expired or whose incoming file is gone, and answers why. */
  async #gone(record: UploadRecord): Promise<HttpProblem> {
    this.#records.remove(record.id);
    // A finished upload still here expired before any module claimed its file.
    if (record.fileId === null) await this.#files.discardIncoming(record.incomingId);
    else this.#files.deleteFile(this.#familyId, record.fileId);
    this.#logger.info({ uploadId: record.id }, "An expired or broken upload was forgotten");
    return new HttpProblem(410, problemTypes.uploadExpired, {
      detail: "The upload is gone. Start it again.",
    });
  }

  async #discardTooLarge(record: UploadRecord): Promise<HttpProblem> {
    this.#records.remove(record.id);
    await this.#files.discardIncoming(record.incomingId);
    return new HttpProblem(413, problemTypes.uploadTooLarge, {
      detail: `The upload sent more than the ${String(record.uploadLength)} bytes it declared.`,
    });
  }
}

function metadataOf(header: string | undefined): UploadMetadata {
  try {
    return parseUploadMetadata(header);
  } catch (error) {
    if (!(error instanceof InvalidUploadMetadataError)) throw error;
    throw new HttpProblem(400, problemTypes.badRequest, { detail: error.message });
  }
}

function statusOf(record: UploadRecord, offset: number): UploadStatus {
  return {
    offset,
    length: record.uploadLength,
    expiresAt: record.expiresAt,
    fileId: record.fileId ?? undefined,
  };
}

function notFound(): HttpProblem {
  return new HttpProblem(404, problemTypes.notFound, { detail: "No such upload." });
}

function offsetMismatch(expected: number, given: number): HttpProblem {
  return new HttpProblem(409, problemTypes.uploadOffsetMismatch, {
    detail: `The upload is at offset ${String(expected)}, not ${String(given)}.`,
  });
}

/** Megabytes as the admin sets them (2^20 bytes each), with at most one decimal. */
function formatMegabytes(bytes: number): string {
  return String(Math.round((bytes / MIB) * 10) / 10);
}
