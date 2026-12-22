import type { Readable } from "node:stream";
import type { Db } from "../../../../platform/database/open.ts";
import type {
  MediaCopies,
  MediaFile,
  ModulePlatform,
  StoredFile,
} from "../../../../platform/modules/index.ts";
import { FileNotUsable } from "../../domain/errors.ts";
import type { FileCopies } from "../../domain/message.ts";
import type {
  AttachableFile,
  FileProcessing,
  FileRemoval,
  PreparedFile,
  UploadClaims,
} from "../../ports/chat-files.ts";

/**
 * Claims through the platform's uploads, on the connection whose transaction the post runs in, so
 * a rollback releases the claim; a check reads on it outside any transaction.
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

  check(
    familyId: string,
    memberId: string,
    fileIds: readonly string[],
  ): readonly AttachableFile[] | undefined {
    const result = this.#uploads.check(this.#db, { familyId, memberId, fileIds });
    return result.claimed ? result.files : undefined;
  }
}

/** Prepares an upload with the platform's media, storing what it makes through the storage port. */
export class PlatformFileProcessing implements FileProcessing {
  readonly #media: ModulePlatform["media"];
  readonly #files: ModulePlatform["files"];

  constructor(media: ModulePlatform["media"], files: ModulePlatform["files"]) {
    this.#media = media;
    this.#files = files;
  }

  async process(
    familyId: string,
    memberId: string,
    upload: AttachableFile,
    stored: (fileId: string) => void,
  ): Promise<PreparedFile> {
    const prepared = await this.#media.prepare(
      { name: upload.name, open: async () => this.#open(familyId, upload.id) },
      async (file: MediaFile) => {
        const made = await this.#files.store(file.open(), {
          familyId,
          ownerMemberId: memberId,
          name: file.name,
          mediaType: file.mediaType,
        });
        stored(made.id);
        return made;
      },
    );
    if (prepared.kind === "plain") return { ...attachable(upload), copies: null };
    return {
      ...attachable(prepared.original),
      copies: prepared.copies === null ? null : copiesOf(prepared.copies),
    };
  }

  async #open(familyId: string, fileId: string): Promise<Readable> {
    const bytes = await this.#files.openRead(familyId, fileId);
    // Deleted since the check, such as by the expired uploads' sweep.
    if (bytes === undefined) throw new FileNotUsable();
    return bytes;
  }
}

function attachable({ id, name, mediaType, size }: AttachableFile): AttachableFile {
  return { id, name, mediaType, size };
}

function copiesOf(copies: MediaCopies<StoredFile>): FileCopies {
  return {
    thumbnailId: copies.thumbnail.id,
    displayId: copies.display.id,
    width: copies.width,
    height: copies.height,
  };
}

/** How many files one statement of the storage port removes. */
const REMOVAL_BATCH = 1000;

/** Removes files through the storage port, whose pending unlinks wait for any snapshot hold. */
export class PlatformFileRemoval implements FileRemoval {
  readonly #files: ModulePlatform["files"];
  readonly #db: Db;

  constructor(files: ModulePlatform["files"], db: Db) {
    this.#files = files;
    this.#db = db;
  }

  remove(familyId: string, fileIds: readonly string[]): void {
    // In batches, as clearing chat history may remove tens of thousands, more than one statement's
    // parameters SQLite takes.
    for (let start = 0; start < fileIds.length; start += REMOVAL_BATCH) {
      this.#files.recordDeletions(this.#db, familyId, fileIds.slice(start, start + REMOVAL_BATCH));
    }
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
