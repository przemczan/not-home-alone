import { randomUUID } from "node:crypto";
import { audienceOf } from "../domain/access.ts";
import type { Document } from "../domain/document.ts";
import { checkFileIds, checkRenewalDate, checkVersion } from "../domain/document-rules.ts";
import type { Actor } from "./actor.ts";
import type { SeenDocument } from "./seen-documents.ts";
import { changeWithFiles, type Writing } from "./writing.ts";

export interface DocumentRenewal {
  readonly expiresOn: string;
  /** The caller's finished uploads, in the order they show. */
  readonly fileIds: readonly string[];
  readonly baseVersion: number;
}

/**
 * Replaces a document's date and files, keeping the old ones as an earlier version
 * (docs/documents/decisions/0005-renew-keeps-history.md).
 */
export class RenewDocument {
  readonly #writing: Writing;

  constructor(writing: Writing) {
    this.#writing = writing;
  }

  async execute(actor: Actor, documentId: string, renewal: DocumentRenewal): Promise<SeenDocument> {
    const { seen, documents, members, files, transactions, changes, reminders, clock } =
      this.#writing;
    const { expiresOn, fileIds } = renewal;
    checkFileIds(fileIds);
    const renewable = (): Document => {
      const document = seen.findFor(actor, documentId, "edit");
      checkVersion(document, renewal.baseVersion);
      checkRenewalDate(document, expiresOn);
      return document;
    };
    renewable();
    const prepared = await files.prepare(actor.familyId, actor.memberId, fileIds);
    const renewed = changeWithFiles(transactions, prepared, (): Document => {
      // Read again, as it may have changed, or been hidden from the caller, meanwhile.
      const document = renewable();
      const now = clock.now();
      const changed: Document = {
        ...document,
        version: document.version + 1,
        updatedAt: now,
        updatedBy: actor.memberId,
        current: { id: randomUUID(), expiresOn, files: prepared.files },
      };
      documents.renew(changed, { renewedBy: actor.memberId, renewedAt: now });
      reminders.followContent(document, changed);
      return changed;
    });
    changes.documentChanged(
      documentId,
      audienceOf(renewed.ownerId, renewed.sharing, members.ids()),
    );
    return seen.answer(actor, renewed);
  }
}
