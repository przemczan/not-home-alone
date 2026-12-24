import { randomUUID } from "node:crypto";
import type { Document, DocumentCategory } from "../domain/document.ts";
import { checkFileIds } from "../domain/document-rules.ts";
import { DocumentActionRefused } from "../domain/errors.ts";
import { DEFAULT_REMINDERS } from "../domain/reminders.ts";
import type { Actor } from "./actor.ts";
import type { SeenDocument } from "./seen-documents.ts";
import { changeWithFiles, type Writing } from "./writing.ts";

export interface NewDocument {
  readonly title: string;
  readonly category: DocumentCategory;
  readonly note: string;
  readonly expiresOn: string | null;
  /** The caller's finished uploads, in the order they show. */
  readonly fileIds: readonly string[];
}

/** Adds a document of the caller's, private until they share it. */
export class AddDocument {
  readonly #writing: Writing;

  constructor(writing: Writing) {
    this.#writing = writing;
  }

  async execute(actor: Actor, input: NewDocument): Promise<SeenDocument> {
    const { seen, documents, files, transactions, changes, reminders, clock } = this.#writing;
    const { familyId, memberId } = actor;
    checkFileIds(input.fileIds);
    const prepared = await files.prepare(familyId, memberId, input.fileIds);
    const document = changeWithFiles(transactions, prepared, (): Document => {
      // Asked again, as preparing photos takes long enough for the permission to change.
      if (seen.readerOf(actor).permission !== "edit") {
        throw new DocumentActionRefused("You need edit on Documents to add a document.");
      }
      const now = clock.now();
      const added: Document = {
        id: randomUUID(),
        familyId,
        ownerId: memberId,
        title: input.title,
        category: input.category,
        note: input.note,
        sharing: { kind: "private" },
        reminders: DEFAULT_REMINDERS,
        version: 1,
        createdAt: now,
        updatedAt: now,
        updatedBy: memberId,
        current: { id: randomUUID(), expiresOn: input.expiresOn, files: prepared.files },
      };
      documents.add(added);
      reminders.follow(added);
      return added;
    });
    changes.documentCreated(document.id, [memberId]);
    return seen.answer(actor, document);
  }
}
