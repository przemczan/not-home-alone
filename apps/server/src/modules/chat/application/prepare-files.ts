import type { AttachableFile, FilePreparer, UploadClaims } from "../ports/chat-files.ts";

/**
 * Prepares a message's files: for now it claims the uploads and attaches the originals as they
 * are. Image copies (docs/chat/decisions/0004-image-copies-without-metadata.md) are made here.
 */
export class PrepareFiles implements FilePreparer {
  readonly #uploads: UploadClaims;

  constructor(uploads: UploadClaims) {
    this.#uploads = uploads;
  }

  prepare(
    familyId: string,
    memberId: string,
    fileIds: readonly string[],
  ): readonly AttachableFile[] | undefined {
    if (fileIds.length === 0) return [];
    return this.#uploads.claim(familyId, memberId, fileIds);
  }
}
