import type { Document, DocumentSharing } from "./document.ts";

/** What the rule of who sees a document reads of it. */
type SeenDocument = Pick<Document, "ownerId" | "sharing">;

/** The member who asks, with their permission on Documents now. */
export interface DocumentReader {
  readonly memberId: string;
  readonly role: "parent" | "child";
  readonly isAdmin: boolean;
  readonly permission: "edit" | "view" | "none";
}

/** What a member may do with a document, as each answer tells the apps. */
export interface DocumentActions {
  /** Change its content, and renew it. */
  readonly edit: boolean;
  /** Change who sees it: the owner, or whoever stands in for a removed one. */
  readonly share: boolean;
  /** Change when it reminds and whom: as `share`. */
  readonly remind: boolean;
  /** Make it private, which a document with no owner can't be. */
  readonly makePrivate: boolean;
  readonly delete: boolean;
}

/**
 * Whether the document is shown to the member: its owner, everyone once it is shared with the
 * family, or a chosen member. Being a Parent or an admin never counts
 * (docs/documents/decisions/0001-private-until-shared.md).
 */
export function isShownTo({ ownerId, sharing }: SeenDocument, memberId: string): boolean {
  if (ownerId === memberId) return true;
  if (sharing.kind === "chosen") return sharing.memberIds.includes(memberId);
  return sharing.kind === "family";
}

/** The one rule of who sees a document: it is shown to them, and Documents isn't hidden from them. */
export function canSee(document: SeenDocument, reader: DocumentReader): boolean {
  return reader.permission !== "none" && isShownTo(document, reader.memberId);
}

/**
 * docs/documents/spec.md, Who may do what. Once the owner is removed, any member with edit who sees
 * the document stands in for them (docs/documents/decisions/0008-removed-owner.md).
 */
export function actionsOf(
  document: SeenDocument,
  reader: DocumentReader,
  ownerRemoved: boolean,
): DocumentActions {
  const edit = reader.permission === "edit" && canSee(document, reader);
  const share = edit && (ownerRemoved || document.ownerId === reader.memberId);
  return {
    edit,
    share,
    remind: share,
    makePrivate: share && !ownerRemoved,
    delete: edit && (share || reader.role === "parent" || reader.isAdmin),
  };
}

/** Those of the family's members the document is shown to, whom its live events go to. */
export function audienceOf(
  ownerId: string,
  sharing: DocumentSharing,
  familyMemberIds: readonly string[],
): readonly string[] {
  return familyMemberIds.filter((memberId) => isShownTo({ ownerId, sharing }, memberId));
}
