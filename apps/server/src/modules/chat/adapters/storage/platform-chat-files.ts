import type { Db } from "../../../../platform/database/open.ts";
import type { ModulePlatform } from "../../../../platform/modules/index.ts";
import type { AttachableFile, FileRemoval, UploadClaims } from "../../ports/chat-files.ts";

/**
 * Claims through the platform's uploads, on the connection whose transaction the post runs in, so
 * a rollback releases the claim.
 */
export class PlatformUploadClaims implements UploadClaims {
  readonly #uploads: ModulePlatform["uploads"];
  readonly #db: Db;

  constructor(uploads: ModulePlatform["uploads"], db: Db) {
    this.#uploads = uploads;
    this.#db = db;
  }

  claim(
    familyId: string,
    memberId: string,
    fileIds: readonly string[],
  ): readonly AttachableFile[] | undefined {
    const result = this.#uploads.claim(this.#db, { familyId, memberId, fileIds });
    return result.claimed ? result.files : undefined;
  }
}

/** Removes files through the storage port, whose pending unlinks wait for any snapshot hold. */
export class PlatformFileRemoval implements FileRemoval {
  readonly #files: ModulePlatform["files"];
  readonly #db: Db;

  constructor(files: ModulePlatform["files"], db: Db) {
    this.#files = files;
    this.#db = db;
  }

  remove(familyId: string, fileIds: readonly string[]): void {
    if (fileIds.length === 0) return;
    this.#files.recordDeletions(this.#db, familyId, fileIds);
  }

  unlinkRemoved(): void {
    // Never rejects: an unlink that fails stays pending for the next pass.
    void this.#files.unlinkPending();
  }
}

/**
 * Collects the files a member's removal or a data deletion removes, for the platform, which
 * records their deletions in its own transaction and unlinks them after (DataRemoved.filesToRemove).
 */
export class CollectedFileRemoval implements FileRemoval {
  readonly #fileIds: string[] = [];

  remove(_familyId: string, fileIds: readonly string[]): void {
    this.#fileIds.push(...fileIds);
  }

  unlinkRemoved(): void {
    // The platform unlinks them once its transaction commits.
  }

  get fileIds(): readonly string[] {
    return [...this.#fileIds];
  }
}
