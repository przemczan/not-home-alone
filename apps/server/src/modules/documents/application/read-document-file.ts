import type { DocumentFile, PhotoCopies } from "../domain/document.ts";
import { DocumentFileNotFound } from "../domain/errors.ts";
import type { Actor } from "./actor.ts";
import type { SeenDocuments } from "./seen-documents.ts";

/** A photo's copies by the route that serves each. */
export type FileCopy = "thumbnail" | "display";

const COPY_IDS: Record<FileCopy, keyof Pick<PhotoCopies, "thumbnailId" | "displayId">> = {
  thumbnail: "thumbnailId",
  display: "displayId",
};

/** Finds a current or earlier file for a caller who sees its document at this moment. */
export class ReadDocumentFile {
  readonly #seen: SeenDocuments;

  constructor(seen: SeenDocuments) {
    this.#seen = seen;
  }

  execute(actor: Actor, fileId: string): DocumentFile {
    return this.#seen.findFile(actor, fileId);
  }

  /** The stored id of a photo's copy; a PDF has none. */
  copyId(actor: Actor, fileId: string, copy: FileCopy): string {
    const { copies } = this.#seen.findFile(actor, fileId);
    if (copies === null) throw new DocumentFileNotFound();
    return copies[COPY_IDS[copy]];
  }
}
