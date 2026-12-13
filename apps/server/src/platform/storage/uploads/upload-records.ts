import { and, eq, isNull, lte } from "drizzle-orm";
import type { Db } from "../../database/open.ts";
import { uploads } from "../../database/schema.ts";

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

  /** Removes the uploads that expired by `now`, finished or not, except those named. */
  removeExpired(now: Date, keep: ReadonlySet<string>): void {
    const expired = this.#db
      .select({ id: uploads.id })
      .from(uploads)
      .where(and(eq(uploads.familyId, this.#familyId), lte(uploads.expiresAt, now)))
      .all();
    for (const { id } of expired) if (!keep.has(id)) this.remove(id);
  }

  /**
   * Removes every upload of the member's, finished or not; answers the incoming files of the
   * unfinished ones, to discard. A finished upload's file stays: the module that uses it deletes it.
   */
  removeAllOfMember(memberId: string): readonly string[] {
    const unfinished = this.#db
      .select({ incomingId: uploads.incomingId })
      .from(uploads)
      .where(
        and(
          eq(uploads.familyId, this.#familyId),
          eq(uploads.memberId, memberId),
          isNull(uploads.fileId),
        ),
      )
      .all();
    this.#db
      .delete(uploads)
      .where(and(eq(uploads.familyId, this.#familyId), eq(uploads.memberId, memberId)))
      .run();
    return unfinished.map((upload) => upload.incomingId);
  }

  /** Removes every unfinished upload; answers how many there were. */
  removeUnfinished(): number {
    return this.#db
      .delete(uploads)
      .where(and(eq(uploads.familyId, this.#familyId), isNull(uploads.fileId)))
      .run().changes;
  }
}
