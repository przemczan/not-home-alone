import type { DocumentCategory, FamilyDocument } from "@nothomealone/contracts";

/** What the form holds of a document besides its files. */
export interface DocumentDraft {
  readonly title: string;
  readonly category: DocumentCategory;
  /** `YYYY-MM-DD`, or "" for none. */
  readonly expiresOn: string;
  readonly note: string;
}

type DocumentContent = Pick<FamilyDocument, "title" | "category" | "expiresOn" | "note">;

export const emptyDraft: DocumentDraft = { title: "", category: "other", expiresOn: "", note: "" };

export function draftOf(document: DocumentContent): DocumentDraft {
  return {
    title: document.title,
    category: document.category,
    expiresOn: document.expiresOn ?? "",
    note: document.note,
  };
}

export function sameDraft(one: DocumentDraft, other: DocumentDraft): boolean {
  return (
    one.title.trim() === other.title.trim() &&
    one.category === other.category &&
    one.expiresOn === other.expiresOn &&
    one.note.trim() === other.note.trim()
  );
}

/**
 * The member's draft over a document saved meanwhile: the fields they changed since `started` stay
 * theirs, and the others take what was saved, so saving over it undoes no more than it must.
 */
export function rebaseDraft(
  draft: DocumentDraft,
  started: DocumentDraft,
  saved: DocumentDraft,
): DocumentDraft {
  return {
    title: draft.title === started.title ? saved.title : draft.title,
    category: draft.category === started.category ? saved.category : draft.category,
    expiresOn: draft.expiresOn === started.expiresOn ? saved.expiresOn : draft.expiresOn,
    note: draft.note === started.note ? saved.note : draft.note,
  };
}
