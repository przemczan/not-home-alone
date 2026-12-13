import { Readable } from "node:stream";
import type { Db } from "../../../../platform/database/open.ts";
import type { FileStorage } from "../../../../platform/storage/file-storage.ts";
import type { AvatarFiles, AvatarSourceFile } from "../../ports/avatar-files.ts";

const AVATAR_NAME = "avatar.webp";
const AVATAR_MEDIA_TYPE = "image/webp";

/**
 * Avatars on the platform's storage port. Its deletions run on `db`, the connection accounts'
 * transactions run on, so one inside an accounts transaction is part of it.
 */
export class StorageAvatarFiles implements AvatarFiles {
  readonly #files: FileStorage;
  readonly #db: Db;

  constructor(files: FileStorage, db: Db) {
    this.#files = files;
    this.#db = db;
  }

  find(familyId: string, fileId: string): AvatarSourceFile | undefined {
    return this.#files.getFile(familyId, fileId);
  }

  open(familyId: string, fileId: string): Promise<Readable | undefined> {
    return this.#files.openRead(familyId, fileId);
  }

  async storeAvatar(familyId: string, ownerMemberId: string, webp: Buffer): Promise<string> {
    const stored = await this.#files.store(Readable.from([webp]), {
      familyId,
      ownerMemberId,
      name: AVATAR_NAME,
      mediaType: AVATAR_MEDIA_TYPE,
    });
    return stored.id;
  }

  deleteInTransaction(familyId: string, fileIds: readonly string[]): void {
    this.#files.recordDeletions(this.#db, familyId, fileIds);
  }

  delete(familyId: string, fileId: string): void {
    this.#files.deleteFile(familyId, fileId);
  }

  unlinkPending(): Promise<void> {
    return this.#files.unlinkPending();
  }
}
