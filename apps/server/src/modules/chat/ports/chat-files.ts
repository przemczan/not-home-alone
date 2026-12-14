/** A stored file's details a message copies when the file is attached. */
export interface AttachableFile {
  readonly id: string;
  readonly name: string;
  readonly mediaType: string;
  /** Bytes. */
  readonly size: number;
}

/**
 * Claims members' finished uploads, which become chat's files
 * (docs/modules/decisions/0013-module-contract-as-built.md). Runs in the caller's open transaction:
 * a file is claimed once, and a rollback releases it.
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
}

/**
 * Makes the files a new message attaches from the member's uploads: the seam where image copies
 * come, so posting never knows how a file is prepared.
 */
export interface FilePreparer {
  /** The files to attach, in the order given; `undefined` when any upload isn't usable. */
  prepare(
    familyId: string,
    memberId: string,
    fileIds: readonly string[],
  ): readonly AttachableFile[] | undefined;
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
