import { FileNotUsable } from "../domain/errors.ts";
import type {
  AttachableFile,
  FilePreparer,
  FileProcessing,
  FileRemoval,
  PreparedFile,
  PreparedFiles,
  UploadClaims,
} from "../ports/chat-files.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";

/**
 * Prepares a message's files (docs/chat/decisions/0004, 0008, 0009): each upload, one after
 * another, becomes an original without metadata with its copies, or stays as sent. The work runs
 * before the post's transaction and the claim inside it, so a refused post leaves the uploads as
 * they were and none of the files made.
 */
export class PrepareFiles implements FilePreparer {
  readonly #uploads: UploadClaims;
  readonly #processing: FileProcessing;
  readonly #removal: FileRemoval;
  readonly #transactions: TransactionRunner;

  constructor(dependencies: {
    readonly uploads: UploadClaims;
    readonly processing: FileProcessing;
    readonly removal: FileRemoval;
    readonly transactions: TransactionRunner;
  }) {
    this.#uploads = dependencies.uploads;
    this.#processing = dependencies.processing;
    this.#removal = dependencies.removal;
    this.#transactions = dependencies.transactions;
  }

  async prepare(
    familyId: string,
    memberId: string,
    fileIds: readonly string[],
  ): Promise<PreparedFiles> {
    const uploads = fileIds.length === 0 ? [] : this.#uploads.check(familyId, memberId, fileIds);
    if (uploads === undefined) throw new FileNotUsable();
    const made: string[] = [];
    const remember = (fileId: string): void => {
      made.push(fileId);
    };
    const files: PreparedFile[] = [];
    try {
      for (const upload of uploads) {
        files.push(await this.#processing.process(familyId, memberId, upload, remember));
      }
    } catch (error) {
      this.#remove(familyId, made);
      throw error;
    }
    return this.#prepared(familyId, memberId, uploads, files, made);
  }

  #prepared(
    familyId: string,
    memberId: string,
    uploads: readonly AttachableFile[],
    files: readonly PreparedFile[],
    made: readonly string[],
  ): PreparedFiles {
    // The upload's own file, once a prepared original stands in its place, is never kept.
    const replaced = uploads
      .filter((upload, index) => files[index]?.id !== upload.id)
      .map((upload) => upload.id);
    return {
      files,
      claim: () => {
        if (uploads.length === 0) return;
        const claimed = this.#uploads.claim(
          familyId,
          memberId,
          uploads.map((upload) => upload.id),
        );
        if (claimed === undefined) throw new FileNotUsable();
        this.#removal.remove(familyId, replaced);
      },
      committed: () => {
        if (replaced.length > 0) this.#removal.unlinkRemoved();
      },
      discard: () => {
        this.#remove(familyId, made);
      },
    };
  }

  /** Removes the files made, in a transaction of their own, and unlinks them. */
  #remove(familyId: string, fileIds: readonly string[]): void {
    if (fileIds.length === 0) return;
    this.#transactions.run(() => {
      this.#removal.remove(familyId, fileIds);
    });
    this.#removal.unlinkRemoved();
  }
}
