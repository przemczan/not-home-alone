import { and, eq, inArray, isNull, lte } from "drizzle-orm";
import type { Db } from "../../database/open.ts";
import { files, uploads } from "../../database/schema.ts";
import type { FileStorage } from "../file-storage.ts";

/** One member's upload, as stored; how many bytes it holds is its incoming file's size. */
export interface UploadRecord {
  readonly id: string;
  readonly memberId: string;
  readonly incomingId: string;
  readonly uploadLength: number;
  readonly fileName: string;
  readonly mediaType: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  /** The stored file, once the upload is finished. */
  readonly fileId: string | null;
  readonly completedAt: Date | null;
}

/** An upload that expired before it was finished, whose incoming file is to be discarded. */
export interface ExpiredUpload {
  readonly id: string;
  readonly incomingId: string;
}

/** What removing a member's uploads left to delete. */
export interface MemberUploadsRemoved {
  /** The incoming files of unfinished uploads. */
  readonly incomingToDiscard: readonly string[];
  /** The stored files of finished uploads no module claimed. */
  readonly unclaimedFileIds: readonly string[];
}

/** The family's upload records; every query is filtered by the family, and by member for ownership. */
export class UploadRecords {
  readonly #db: Db;
  readonly #familyId: string;

  constructor(db: Db, familyId: string) {
    this.#db = db;
    this.#familyId = familyId;
  }

  add(record: UploadRecord): void {
    this.#db
      .insert(uploads)
      .values({ ...record, familyId: this.#familyId })
      .run();
  }

  /** The member's upload, or `undefined` when there is none or it is another member's. */
  findOwn(memberId: string, uploadId: string): UploadRecord | undefined {
    const row = this.#db
      .select()
      .from(uploads)
      .where(
        and(
          eq(uploads.familyId, this.#familyId),
          eq(uploads.memberId, memberId),
          eq(uploads.id, uploadId),
        ),
      )
      .get();
    if (row === undefined) return undefined;
    const { familyId: _familyId, ...record } = row;
    return record;
  }

  markFinished(uploadId: string, fileId: string, at: Date): void {
    this.#db
      .update(uploads)
      .set({ fileId, completedAt: at })
      .where(and(eq(uploads.familyId, this.#familyId), eq(uploads.id, uploadId)))
      .run();
  }

  remove(uploadId: string): void {
    this.#db
      .delete(uploads)
      .where(and(eq(uploads.familyId, this.#familyId), eq(uploads.id, uploadId)))
      .run();
  }

  /** The unfinished uploads that expired by `now`. */
  expiredUnfinished(now: Date): ExpiredUpload[] {
    return this.#db
      .select({ id: uploads.id, incomingId: uploads.incomingId })
      .from(uploads)
      .where(
        and(
          eq(uploads.familyId, this.#familyId),
          isNull(uploads.fileId),
          lte(uploads.expiresAt, now),
        ),
      )
      .all();
  }

  /**
   * Removes the uploads that expired by `now`, finished or not, except those named, and records
   * the files of the finished ones for deletion in the same transaction: an upload's row stays
   * until a module claims it, so a finished upload still here was never used. Answers how many
   * files it named; the caller unlinks them.
   */
  removeExpired(
    now: Date,
    keep: ReadonlySet<string>,
    storage: Pick<FileStorage, "recordDeletions">,
  ): number {
    return this.#db.transaction(
      (tx) => {
        const expired = tx
          .select({ id: uploads.id, fileId: uploads.fileId })
          .from(uploads)
          .where(and(eq(uploads.familyId, this.#familyId), lte(uploads.expiresAt, now)))
          .all()
          .filter((upload) => !keep.has(upload.id));
        if (expired.length === 0) return 0;
        tx.delete(uploads)
          .where(
            inArray(
              uploads.id,
              expired.map((upload) => upload.id),
            ),
          )
          .run();
        const unclaimedFileIds = expired.flatMap((upload) =>
          upload.fileId === null ? [] : [upload.fileId],
        );
        storage.recordDeletions(tx, this.#familyId, unclaimedFileIds);
        return unclaimedFileIds.length;
      },
      { behavior: "immediate" },
    );
  }

  /**
   * Removes every upload of the member's, finished or not. Answers the incoming files of the
   * unfinished ones, to discard, and the files of the finished ones, never claimed by a module, to
   * delete: a claimed upload has no row left.
   */
  removeAllOfMember(memberId: string): MemberUploadsRemoved {
    const ofMember = this.#db
      .select({ incomingId: uploads.incomingId, fileId: uploads.fileId, stored: files.id })
      .from(uploads)
      // A finished upload's file may be gone already, such as an avatar's source.
      .leftJoin(files, and(eq(files.id, uploads.fileId), eq(files.familyId, this.#familyId)))
      .where(and(eq(uploads.familyId, this.#familyId), eq(uploads.memberId, memberId)))
      .all();
    this.#db
      .delete(uploads)
      .where(and(eq(uploads.familyId, this.#familyId), eq(uploads.memberId, memberId)))
      .run();
    return {
      incomingToDiscard: ofMember.flatMap((upload) =>
        upload.fileId === null ? [upload.incomingId] : [],
      ),
      unclaimedFileIds: ofMember.flatMap((upload) =>
        upload.stored === null ? [] : [upload.stored],
      ),
    };
  }

  /** Removes every unfinished upload; answers how many there were. */
  removeUnfinished(): number {
    return this.#db
      .delete(uploads)
      .where(and(eq(uploads.familyId, this.#familyId), isNull(uploads.fileId)))
      .run().changes;
  }
}
