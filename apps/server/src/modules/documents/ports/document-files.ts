import type { DocumentFile } from "../domain/document.ts";

/**
 * A change's new files, prepared before its transaction, which can't wait for photos: exactly one
 * of {@link committed} and {@link discard} follows.
 */
export interface PreparedFiles {
  /** The files to keep, in the order of the uploads given. */
  readonly files: readonly DocumentFile[];
  /**
   * In the change's open transaction: claims the uploads, and removes the as-sent file of each
   * photo whose prepared original stands in its place. Throws `file-not-usable` when an upload
   * can't be claimed any more, such as one of a member removed in between.
   */
  claim(): void;
  /** Once the change committed: unlinks the as-sent files removed; never fails. */
  committed(): void;
  /** Once the change failed: removes the files made; the uploads stay as they were. */
  discard(): void;
}

/** The files of documents, through the platform's uploads, media and storage. */
export interface DocumentFiles {
  /**
   * Outside any transaction: prepares the member's finished uploads, a photo upright without its
   * metadata and with its copies, a PDF as sent. Throws `file-not-usable`, `FileTypeNotSupported`
   * or `MediaProcessingBusy`, and then leaves none of the files it made and every upload unclaimed.
   */
  prepare(familyId: string, memberId: string, uploadIds: readonly string[]): Promise<PreparedFiles>;
  /** In the caller's open transaction, once the documents' own rows of the files are gone. */
  remove(familyId: string, storedFileIds: readonly string[]): void;
  /** After the commit: unlinks what was removed; never fails the caller. */
  unlinkRemoved(): void;
}
