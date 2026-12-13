import type { Readable } from "node:stream";

/** A stored file, as an avatar's source or the avatar itself. */
export interface AvatarSourceFile {
  readonly id: string;
  /** The media type the upload declared; the decoder checks the bytes too. */
  readonly mediaType: string;
  /** The member who uploaded it. */
  readonly ownerMemberId: string;
}

/**
 * What accounts needs of the platform's file storage for avatars
 * (docs/architecture/decisions/0017-write-once-storage-port.md): files are written once, so a new
 * avatar is a new file and the old one is deleted.
 */
export interface AvatarFiles {
  /** The family's file, or `undefined` when the family has no such file. */
  find(familyId: string, fileId: string): AvatarSourceFile | undefined;
  /** The file's bytes, or `undefined` when the family has no such file. */
  open(familyId: string, fileId: string): Promise<Readable | undefined>;
  /** Stores a new avatar for `ownerMemberId`; answers its file id. */
  storeAvatar(familyId: string, ownerMemberId: string, webp: Buffer): Promise<string>;
  /**
   * Deletes the family's files in the transaction that is open, so they go only if it commits;
   * call {@link unlinkPending} after it does.
   */
  deleteInTransaction(familyId: string, fileIds: readonly string[]): void;
  /** Deletes a file on its own, as when its avatar couldn't be saved. */
  delete(familyId: string, fileId: string): void;
  /** Unlinks the deleted files from the disk, once their deletions are committed. */
  unlinkPending(): Promise<void>;
}
