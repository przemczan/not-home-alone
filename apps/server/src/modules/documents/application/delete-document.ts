import { audienceOf } from "../domain/access.ts";
import type { Actor } from "./actor.ts";
import type { Writing } from "./writing.ts";

/** Deletes a document with its history and files, for good. */
export class DeleteDocument {
  readonly #writing: Writing;

  constructor(writing: Writing) {
    this.#writing = writing;
  }

  execute(actor: Actor, documentId: string): void {
    const { seen, documents, members, files, transactions, changes, reminders } = this.#writing;
    const { ownerId, sharing } = transactions.run(() => {
      const document = seen.findFor(actor, documentId, "delete");
      files.remove(actor.familyId, documents.delete(actor.familyId, documentId));
      reminders.end(documentId);
      return document;
    });
    files.unlinkRemoved();
    changes.documentDeleted(documentId, audienceOf(ownerId, sharing, members.ids()));
  }
}
