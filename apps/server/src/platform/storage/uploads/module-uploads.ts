import { and, eq, gt, inArray } from "drizzle-orm";
import type { Clock } from "../../clock.ts";
import type { Db } from "../../database/open.ts";
import { files, uploads } from "../../database/schema.ts";
import type { StoredFile } from "../file-storage.ts";

/** Whose uploads a module claims, and which. */
export interface UploadClaim {
  readonly familyId: string;
  readonly memberId: string;
  readonly fileIds: readonly string[];
}

/** Every file claimed, in the order asked, or the ids that can't be. */
export type UploadClaimResult =
  | { readonly claimed: true; readonly files: readonly StoredFile[] }
  | { readonly claimed: false; readonly refusedFileIds: readonly string[] };

/**
 * How a module takes a member's finished uploads as its own files
 * (docs/modules/decisions/0013-module-contract-as-built.md): only the member's own finished,
 * unexpired upload in the family, while its file is still stored. A claim deletes the upload rows
 * in the caller's transaction, so a file is claimed once, and a rollback releases it.
 */
export interface ModuleUploads {
  /** Claims all the files or none: refused ids leave every upload as it was. */
  claim(tx: Db, claim: UploadClaim): UploadClaimResult;
  /**
   * Answers what {@link claim} would, claiming nothing, such as before a module's slow work on the
   * files outside its transaction; the claim still decides, as another may claim them in between.
   */
  check(tx: Db, claim: UploadClaim): UploadClaimResult;
}

/** {@link ModuleUploads} over the `uploads` and `files` tables, read in the caller's transaction. */
export class UploadClaims implements ModuleUploads {
  readonly #clock: Clock;

  constructor(clock: Clock) {
    this.#clock = clock;
  }

  claim(tx: Db, claim: UploadClaim): UploadClaimResult {
    const { result, uploadIds } = this.#usable(tx, claim);
    if (result.claimed && uploadIds.length > 0) {
      tx.delete(uploads).where(inArray(uploads.id, uploadIds)).run();
    }
    return result;
  }

  check(tx: Db, claim: UploadClaim): UploadClaimResult {
    return this.#usable(tx, claim).result;
  }

  /** The claim's answer, and the upload rows a claim deletes. */
  #usable(
    tx: Db,
    { familyId, memberId, fileIds }: UploadClaim,
  ): { readonly result: UploadClaimResult; readonly uploadIds: readonly string[] } {
    const wanted = [...new Set(fileIds)];
    const rows =
      wanted.length === 0
        ? []
        : tx
            .select({ uploadId: uploads.id, file: files })
            .from(uploads)
            // An inner join: a finished upload whose file was deleted since is no longer usable.
            .innerJoin(files, and(eq(files.id, uploads.fileId), eq(files.familyId, familyId)))
            .where(
              and(
                eq(uploads.familyId, familyId),
                eq(uploads.memberId, memberId),
                inArray(uploads.fileId, wanted),
                gt(uploads.expiresAt, this.#clock.now()),
              ),
            )
            .all();
    const byFileId = new Map(rows.map((row) => [row.file.id, row]));
    const refusedFileIds = wanted.filter((fileId) => !byFileId.has(fileId));
    if (refusedFileIds.length > 0) {
      return { result: { claimed: false, refusedFileIds }, uploadIds: [] };
    }
    return {
      result: {
        claimed: true,
        files: fileIds.map((fileId) => {
          const row = byFileId.get(fileId);
          if (row === undefined) throw new Error(`File ${fileId} was claimed but not read`);
          return row.file;
        }),
      },
      uploadIds: rows.map((row) => row.uploadId),
    };
  }
}
