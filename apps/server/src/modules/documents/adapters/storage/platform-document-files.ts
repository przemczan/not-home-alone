import type { Readable } from "node:stream";
import type { Db } from "../../../../platform/database/open.ts";
import type { MediaFile, ModulePlatform, StoredFile } from "../../../../platform/modules/index.ts";
import type { DocumentFile } from "../../domain/document.ts";
import { FileTypeNotSupported, fileNotUsable } from "../../domain/errors.ts";
import type { DocumentFiles, PreparedFiles } from "../../ports/document-files.ts";

const PDF_MEDIA_TYPE = "application/pdf";
/** What every PDF starts with; it tells one whatever its name or declared type. */
const PDF_SIGNATURE = Buffer.from("%PDF-", "latin1");

/**
 * Documents' files through the platform's uploads, media and storage, on the connection whose
 * transaction a change runs in, so a rollback releases its claim and keeps its files' rows.
 */
export class PlatformDocumentFiles implements DocumentFiles {
  readonly #uploads: ModulePlatform["uploads"];
  readonly #media: ModulePlatform["media"];
  readonly #files: ModulePlatform["files"];
  readonly #db: Db;

  constructor(platform: Pick<ModulePlatform, "uploads" | "media" | "files" | "database">) {
    this.#uploads = platform.uploads;
    this.#media = platform.media;
    this.#files = platform.files;
    this.#db = platform.database.db;
  }

  async prepare(
    familyId: string,
    memberId: string,
    uploadIds: readonly string[],
  ): Promise<PreparedFiles> {
    const claim = { familyId, memberId, fileIds: uploadIds };
    const checked = this.#uploads.check(this.#db, claim);
    if (!checked.claimed) throw fileNotUsable();
    const made: string[] = [];
    const discard = (): void => {
      this.#discard(familyId, made);
    };
    const files: DocumentFile[] = [];
    try {
      for (const upload of checked.files) {
        files.push(await this.#prepareOne(upload, memberId, made));
      }
    } catch (error) {
      discard();
      throw error;
    }
    const kept = new Set(files.map((file) => file.id));
    const replaced = uploadIds.filter((uploadId) => !kept.has(uploadId));
    return {
      files,
      claim: () => {
        if (!this.#uploads.claim(this.#db, claim).claimed) throw fileNotUsable();
        this.remove(familyId, replaced);
      },
      committed: () => {
        if (replaced.length > 0) this.unlinkRemoved();
      },
      discard,
    };
  }

  remove(familyId: string, storedFileIds: readonly string[]): void {
    if (storedFileIds.length === 0) return;
    this.#files.recordDeletions(this.#db, familyId, storedFileIds);
  }

  unlinkRemoved(): void {
    // Never rejects: an unlink that fails stays pending for the next pass.
    void this.#files.unlinkPending();
  }

  /** Adds each file it stores to `made` at once, for the caller to remove should anything fail. */
  async #prepareOne(upload: StoredFile, memberId: string, made: string[]): Promise<DocumentFile> {
    if (await this.#isPdf(upload)) {
      return documentFile({ ...upload, mediaType: PDF_MEDIA_TYPE }, memberId, null);
    }
    const prepared = await this.#media.prepare(
      { name: upload.name, open: async () => this.#open(upload) },
      async (file: MediaFile) => {
        const stored = await this.#files.store(file.open(), {
          familyId: upload.familyId,
          ownerMemberId: memberId,
          name: file.name,
          mediaType: file.mediaType,
        });
        made.push(stored.id);
        return stored;
      },
    );
    // Whatever was made of a video goes with the failure.
    if (prepared.kind !== "image") throw new FileTypeNotSupported(upload.id);
    const { thumbnail, display, width, height } = prepared.copies;
    return documentFile(prepared.original, memberId, {
      thumbnailId: thumbnail.id,
      displayId: display.id,
      width,
      height,
    });
  }

  async #isPdf(upload: StoredFile): Promise<boolean> {
    if (upload.size < PDF_SIGNATURE.length) return false;
    const start = await this.#open(upload, { start: 0, end: PDF_SIGNATURE.length - 1 });
    const chunks: Buffer[] = [];
    for await (const chunk of start) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks).equals(PDF_SIGNATURE);
  }

  async #open(
    { familyId, id }: StoredFile,
    range?: { readonly start: number; readonly end: number },
  ): Promise<Readable> {
    const bytes = await this.#files.openRead(familyId, id, range);
    // Deleted since the check, such as by the expired uploads' sweep.
    if (bytes === undefined) throw fileNotUsable();
    return bytes;
  }

  #discard(familyId: string, fileIds: readonly string[]): void {
    if (fileIds.length === 0) return;
    for (const fileId of fileIds) this.#files.deleteFile(familyId, fileId);
    this.unlinkRemoved();
  }
}

function documentFile(
  { id, name, mediaType, size }: StoredFile,
  addedBy: string,
  copies: DocumentFile["copies"],
): DocumentFile {
  return { id, name, mediaType, size, addedBy, copies };
}
