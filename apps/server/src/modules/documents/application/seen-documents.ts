import { actionsOf, canSee, type DocumentActions, type DocumentReader } from "../domain/access.ts";
import type { Document, EarlierPeriod } from "../domain/document.ts";
import { DocumentActionRefused, DocumentFileNotFound, DocumentNotFound } from "../domain/errors.ts";
import type {
  DocumentRepository,
  FileOfDocument,
  ListedDocument,
} from "../ports/document-repository.ts";
import type { Members } from "../ports/members.ts";
import type { Actor } from "./actor.ts";

/** What the caller may do with a document they see. */
export interface WithActions {
  readonly actions: DocumentActions;
}

export type SeenListedDocument = ListedDocument & WithActions;

/** A document as the caller is answered it, with its history. */
export interface SeenDocument extends WithActions {
  readonly document: Document;
  readonly history: readonly EarlierPeriod[];
}

const REFUSALS: Record<Exclude<keyof DocumentActions, "makePrivate">, string> = {
  edit: "You need edit on Documents to change this document.",
  share: "Only the document's owner may change who sees it.",
  remind: "Only the document's owner may change its reminders.",
  delete: "Only the document's owner, a Parent or an admin may delete it.",
};

/**
 * The one way every use case reaches documents: it answers only those the caller may see now, and
 * any other as not found (docs/documents/spec.md, Who sees a document).
 */
export class SeenDocuments {
  readonly #documents: DocumentRepository;
  readonly #members: Members;

  constructor(dependencies: { readonly documents: DocumentRepository; readonly members: Members }) {
    this.#documents = dependencies.documents;
    this.#members = dependencies.members;
  }

  list(actor: Actor): readonly SeenListedDocument[] {
    const reader = this.readerOf(actor);
    const memberIds = new Set(this.#members.ids());
    return this.#documents
      .list(actor.familyId)
      .filter((document) => canSee(document, reader))
      .map((document) => ({
        ...document,
        actions: actionsOf(document, reader, !memberIds.has(document.ownerId)),
      }));
  }

  find(actor: Actor, documentId: string): Document {
    const document = this.#documents.find(actor.familyId, documentId);
    if (document === undefined || !canSee(document, this.readerOf(actor))) {
      throw new DocumentNotFound();
    }
    return document;
  }

  /** Whether the member may see the document now, asked of a notification, which names no family. */
  isSeenBy(member: Omit<DocumentReader, "permission">, documentId: string): boolean {
    const document = this.#documents.findForMember(member.memberId, documentId);
    const { memberId, role, isAdmin } = member;
    const reader = { memberId, role, isAdmin };
    return (
      document !== undefined &&
      canSee(document, { ...reader, permission: this.#members.permissionOf(reader) })
    );
  }

  /** The document, if the caller may see it and do this to it. */
  findFor(actor: Actor, documentId: string, action: keyof typeof REFUSALS): Document {
    const document = this.find(actor, documentId);
    if (!this.#actionsOf(document, this.readerOf(actor))[action]) {
      throw new DocumentActionRefused(REFUSALS[action]);
    }
    return document;
  }

  findFile(actor: Actor, fileId: string): FileOfDocument["file"] {
    const found = this.#documents.findFile(actor.familyId, fileId);
    if (found === undefined || !canSee(found.document, this.readerOf(actor))) {
      throw new DocumentFileNotFound();
    }
    return found.file;
  }

  /** The document as the caller is answered it, once they were found to see it. */
  answer(actor: Actor, document: Document): SeenDocument {
    return {
      document,
      history: this.#documents.history(actor.familyId, document.id),
      actions: this.#actionsOf(document, this.readerOf(actor)),
    };
  }

  readerOf({ memberId, role, isAdmin }: Actor): DocumentReader {
    const member = { memberId, role, isAdmin };
    return { ...member, permission: this.#members.permissionOf(member) };
  }

  #actionsOf(document: Pick<Document, "ownerId" | "sharing">, reader: DocumentReader) {
    return actionsOf(document, reader, !this.#members.has(document.ownerId));
  }
}
