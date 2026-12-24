import { audienceOf } from "../domain/access.ts";
import type { Document, DocumentFile } from "../domain/document.ts";
import { checkFileIds, checkVersion } from "../domain/document-rules.ts";
import { fileNotUsable } from "../domain/errors.ts";
import type { Actor } from "./actor.ts";
import type { NewDocument } from "./add-document.ts";
import type { SeenDocument } from "./seen-documents.ts";
import { changeWithFiles, type Writing } from "./writing.ts";

export interface DocumentEdit extends NewDocument {
  /** Each a file the document has now, or one of the caller's finished uploads, in their order. */
  readonly fileIds: readonly string[];
  readonly baseVersion: number;
}

/**
 * Saves a document's content. An edit corrects, so it makes no earlier version, and a file it
 * leaves out is deleted for good (docs/documents/decisions/0005-renew-keeps-history.md).
 */
export class SaveDocument {
  readonly #writing: Writing;

  constructor(writing: Writing) {
    this.#writing = writing;
  }

  async execute(actor: Actor, documentId: string, edit: DocumentEdit): Promise<SeenDocument> {
    const { seen, documents, members, files, transactions, changes, reminders, clock } =
      this.#writing;
    checkFileIds(edit.fileIds);
    const editable = (): Document => {
      const document = seen.findFor(actor, documentId, "edit");
      checkVersion(document, edit.baseVersion);
      return document;
    };
    const kept = new Set(editable().current.files.map((file) => file.id));
    const uploadIds = edit.fileIds.filter((fileId) => !kept.has(fileId));
    const prepared = await files.prepare(actor.familyId, actor.memberId, uploadIds);
    const saved = changeWithFiles(transactions, prepared, (): Document => {
      // Read again, as it may have changed, or been hidden from the caller, meanwhile.
      const document = editable();
      const { title, category, note, expiresOn } = edit;
      const changed: Document = {
        ...document,
        title,
        category,
        note,
        version: document.version + 1,
        updatedAt: clock.now(),
        updatedBy: actor.memberId,
        current: {
          ...document.current,
          expiresOn,
          files: filesInOrder(edit.fileIds, document.current.files, uploadIds, prepared.files),
        },
      };
      files.remove(actor.familyId, documents.save(changed));
      reminders.followContent(document, changed);
      return changed;
    });
    files.unlinkRemoved();
    changes.documentChanged(documentId, audienceOf(saved.ownerId, saved.sharing, members.ids()));
    return seen.answer(actor, saved);
  }
}

/** The files the edit names, each a current one or the one prepared from its upload. */
function filesInOrder(
  fileIds: readonly string[],
  current: readonly DocumentFile[],
  uploadIds: readonly string[],
  prepared: readonly DocumentFile[],
): DocumentFile[] {
  return fileIds.map((fileId) => {
    const file = current.find((each) => each.id === fileId) ?? prepared[uploadIds.indexOf(fileId)];
    if (file === undefined) throw fileNotUsable();
    return file;
  });
}
