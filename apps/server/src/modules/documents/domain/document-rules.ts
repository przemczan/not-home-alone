import { DOCUMENT_FILES_MAX, type Document, type DocumentSharing } from "./document.ts";
import { DocumentChangedSince, InvalidDocument } from "./errors.ts";

/** A document has 1 to 10 files, none of them twice. */
export function checkFileIds(fileIds: readonly string[]): void {
  if (fileIds.length === 0 || fileIds.length > DOCUMENT_FILES_MAX) {
    throw new InvalidDocument(
      "file-count-not-allowed",
      `A document has 1 to ${String(DOCUMENT_FILES_MAX)} files.`,
    );
  }
  if (new Set(fileIds).size !== fileIds.length) {
    throw new InvalidDocument("duplicate-file", "A file is given twice.");
  }
}

/** Refuses a change that started from an older version, so nobody's change is lost unseen. */
export function checkVersion(document: Document, baseVersion: number): void {
  if (document.version !== baseVersion) throw new DocumentChangedSince(document.version);
}

/** A Renew's date is later than the current one; a document without a date takes any. */
export function checkRenewalDate(document: Document, expiresOn: string): void {
  const current = document.current.expiresOn;
  if (current !== null && expiresOn <= current) {
    throw new InvalidDocument(
      "renewal-date-not-later",
      "The new date must be later than the current one.",
    );
  }
}

/** Who sees the document from the choice made; `chosen` names members, and nothing else does. */
export function sharingOf(
  kind: DocumentSharing["kind"],
  chosenMemberIds: readonly string[],
): DocumentSharing {
  const memberIds = [...new Set(chosenMemberIds)];
  if ((kind === "chosen") !== memberIds.length > 0) {
    throw new InvalidDocument(
      "members-not-chosen",
      "Choose one member at least to share with chosen members, and none otherwise.",
    );
  }
  return kind === "chosen" ? { kind, memberIds } : { kind };
}

/** The same members see a document under both. */
export function isSameSharing(one: DocumentSharing, other: DocumentSharing): boolean {
  if (one.kind !== "chosen" || other.kind !== "chosen") return one.kind === other.kind;
  return (
    one.memberIds.length === other.memberIds.length &&
    one.memberIds.every((memberId) => other.memberIds.includes(memberId))
  );
}
