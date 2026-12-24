import { audienceOf } from "../domain/access.ts";
import type { DocumentSharing } from "../domain/document.ts";
import type { DocumentChanges } from "../ports/document-changes.ts";
import type { DocumentRepository, ListedDocument } from "../ports/document-repository.ts";
import type { Members } from "../ports/members.ts";
import type { RemindersInStep } from "./reminders-in-step.ts";

/**
 * What a member's removal does to documents (docs/documents/decisions/0008-removed-owner.md):
 * their private ones go, those they shared stay, and those shared with them as a chosen member
 * lose them. Its reminders go on to whoever is left to remind.
 */
export class RemoveMemberFromDocuments {
  readonly #documents: DocumentRepository;
  readonly #members: Members;
  readonly #changes: DocumentChanges;
  readonly #reminders: RemindersInStep;

  constructor(dependencies: {
    readonly documents: DocumentRepository;
    readonly members: Members;
    readonly changes: DocumentChanges;
    readonly reminders: RemindersInStep;
  }) {
    this.#documents = dependencies.documents;
    this.#members = dependencies.members;
    this.#changes = dependencies.changes;
    this.#reminders = dependencies.reminders;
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
      const { memberIds: picked } = document.reminders;
      const hasNoOwner = !others.includes(ownerId);
      const remindersChange =
        ownerId === memberId || picked.includes(memberId) || (hasNoOwner && picked.length === 0);
      if (!isChosen && !remindersChange) continue;
      const sharing = withoutMember(document, memberId);
      if (sharing.kind === "private" && hasNoOwner) {
        // Nobody is left who could see it, nor hear that it went.
        filesToRemove.push(...this.#documents.delete(familyId, id));
        this.#reminders.end(id);
        continue;
      }
      if (isChosen) this.#documents.changeSharing(familyId, id, sharing);
      if (remindersChange) this.#remindOthers({ ...document, sharing }, others);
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

  /**
   * Reminds only the others of the document. With no owner and nobody left picked, it picks every
   * member with edit who sees it, or everyone who does when none has edit.
   */
  #remindOthers(document: ListedDocument, others: readonly string[]): void {
    const { id, familyId, ownerId, sharing } = document;
    let memberIds = document.reminders.memberIds.filter((each) => others.includes(each));
    if (memberIds.length === 0 && !others.includes(ownerId)) {
      const permissionOf = (each: string) => this.#members.permissionOfMember(each);
      const seeIt = audienceOf(ownerId, sharing, others).filter(
        (each) => permissionOf(each) !== "none",
      );
      const withEdit = seeIt.filter((each) => permissionOf(each) === "edit");
      memberIds = withEdit.length > 0 ? withEdit : seeIt;
    }
    const reminders = { ...document.reminders, memberIds };
    this.#documents.changeReminders(familyId, id, reminders);
    this.#reminders.followListed({ ...document, reminders }, others);
  }
}

/** Who sees the document once the member is gone; with nobody left chosen it is private again. */
function withoutMember({ sharing }: ListedDocument, memberId: string): DocumentSharing {
  if (sharing.kind !== "chosen") return sharing;
  const memberIds = sharing.memberIds.filter((each) => each !== memberId);
  return memberIds.length === 0 ? { kind: "private" } : { kind: "chosen", memberIds };
}
