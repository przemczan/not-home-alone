import type { FileCopies } from "../domain/message.ts";

/** A stored file's details a message copies when the file is attached. */
export interface AttachableFile {
  readonly id: string;
  readonly name: string;
  readonly mediaType: string;
  /** Bytes. */
  readonly size: number;
}

/** A file to attach as the server prepared it: the stored original, with the copies it made. */
export interface PreparedFile extends AttachableFile {
  readonly copies: FileCopies | null;
}

/**
 * Claims members' finished uploads, which become chat's files
 * (docs/modules/decisions/0013-module-contract-as-built.md). A claim runs in the caller's open
 * transaction: a file is claimed once, and a rollback releases it.
 */
export interface UploadClaims {
  /**
   * The member's own finished, unexpired uploads in the family, in the order asked, all claimed;
   * or `undefined` when any can't be, which claims none.
   */
  claim(
    familyId: string,
    memberId: string,
    fileIds: readonly string[],
  ): readonly AttachableFile[] | undefined;
  /** What {@link claim} would answer now, claiming none, such as before preparing the files. */
  check(
    familyId: string,
    memberId: string,
    fileIds: readonly string[],
  ): readonly AttachableFile[] | undefined;
}

/**
 * Prepares one upload as docs/chat/decisions/0004, 0008 and 0009 say: an image's original without
 * metadata and its copies, a video stripped with its poster's copies, or the upload kept as sent.
 */
export interface FileProcessing {
  /**
   * Stores the files made, owned by the member, and tells each stored id to `stored` at once, so
   * the caller removes them should anything after fail. Throws `MediaProcessingBusy` when the
   * server's media slot stayed taken, and `FileNotUsable` when the upload's file is gone.
   */
  process(
    familyId: string,
    memberId: string,
    upload: AttachableFile,
    stored: (fileId: string) => void,
  ): Promise<PreparedFile>;
}

/**
 * A new message's files, prepared before its transaction, as the post's synchronous transaction
 * can't wait for images and videos.
 */
export interface PreparedFiles {
  /** The files to attach, in the order given. */
  readonly files: readonly PreparedFile[];
  /**
   * In the post's open transaction: claims the uploads, and removes the as-sent file of each the
   * server replaced with its prepared original. Throws `FileNotUsable` when an upload can't be
   * claimed any more, such as one another post claimed in between.
   */
  claim(): void;
  /** Once the post committed: unlinks the as-sent files removed; never fails. */
  committed(): void;
  /**
   * Once the post's transaction failed: removes the files made, in a transaction of their own, and
   * unlinks them; the uploads stay as they were.
   */
  discard(): void;
}

/**
 * Makes the files a new message attaches from the member's uploads: the seam where image copies
 * are made, so posting never knows how a file is prepared.
 */
export interface FilePreparer {
  /**
   * Outside any transaction: checks every upload is the member's own and unclaimed, throwing
   * `FileNotUsable` with nothing prepared, then prepares each in order. Throws
   * `MediaProcessingBusy` when the server is busy with other media; whatever it throws, it leaves
   * none of the files it made and every upload unclaimed.
   */
  prepare(familyId: string, memberId: string, fileIds: readonly string[]): Promise<PreparedFiles>;
}

/**
 * Removes chat's files through the storage port: their rows go in the caller's transaction, and
 * their bytes once it commits, unless a snapshot holds them.
 */
export interface FileRemoval {
  /** In the caller's open transaction, once chat's own rows of them are gone. */
  remove(familyId: string, fileIds: readonly string[]): void;
  /** After the commit: unlinks what was removed; never fails the caller. */
  unlinkRemoved(): void;
}
