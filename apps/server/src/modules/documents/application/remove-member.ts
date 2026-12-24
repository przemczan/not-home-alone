import { audienceOf } from "../domain/access.ts";
import type { DocumentSharing } from "../domain/document.ts";
import type { DocumentChanges } from "../ports/document-changes.ts";
import type { DocumentRepository, ListedDocument } from "../ports/document-repository.ts";
import type { Members } from "../ports/members.ts";

/**
 * What a member's removal does to documents (docs/documents/decisions/0008-removed-owner.md):
 * their private ones go, those they shared stay, and those shared with them as a chosen member
 * lose them.
 */
export class RemoveMemberFromDocuments {
  readonly #documents: DocumentRepository;
  readonly #members: Members;
  readonly #changes: DocumentChanges;

  constructor(dependencies: {
    readonly documents: DocumentRepository;
    readonly members: Members;
    readonly changes: DocumentChanges;
  }) {
    this.#documents = dependencies.documents;
    this.#members = dependencies.members;
    this.#changes = dependencies.changes;
  }

  /**
   * Runs in the removal's transaction, where the member may still be listed as one of the family.
   * Answers the stored files to remove, and what to do once it commits: tell those who still see
   * each document it touched.
   */
  execute(
    familyId: string,
    memberId: string,
  ): { readonly filesToRemove: readonly string[]; readonly afterCommit: () => void } {
    const others = this.#members.ids().filter((each) => each !== memberId);
    const filesToRemove: string[] = [];
    const changed: { readonly documentId: string; readonly audience: readonly string[] }[] = [];
    for (const document of this.#documents.list(familyId)) {
      const { id, ownerId, sharing: before } = document;
      const isChosen = before.kind === "chosen" && before.memberIds.includes(memberId);
      if (ownerId !== memberId && !isChosen) continue;
      const sharing = withoutMember(document, memberId);
      if (sharing.kind === "private" && !others.includes(ownerId)) {
        // Nobody is left who could see it, nor hear that it went.
        filesToRemove.push(...this.#documents.delete(familyId, id));
        continue;
      }
      if (isChosen) this.#documents.changeSharing(familyId, id, sharing);
      changed.push({ documentId: id, audience: audienceOf(ownerId, sharing, others) });
    }
    return {
      filesToRemove,
      afterCommit: () => {
        for (const { documentId, audience } of changed) {
          this.#changes.documentChanged(documentId, audience);
        }
      },
    };
  }
}

/** Who sees the document once the member is gone; with nobody left chosen it is private again. */
function withoutMember({ sharing }: ListedDocument, memberId: string): DocumentSharing {
  if (sharing.kind !== "chosen") return sharing;
  const memberIds = sharing.memberIds.filter((each) => each !== memberId);
  return memberIds.length === 0 ? { kind: "private" } : { kind: "chosen", memberIds };
}
