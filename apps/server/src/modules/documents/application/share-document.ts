import { audienceOf } from "../domain/access.ts";
import type { Document, DocumentSharing } from "../domain/document.ts";
import { isSameSharing, sharingOf } from "../domain/document-rules.ts";
import { InvalidDocument } from "../domain/errors.ts";
import { remindersOfThoseShown } from "../domain/reminders.ts";
import type { Actor } from "./actor.ts";
import type { SeenDocument } from "./seen-documents.ts";
import type { Writing } from "./writing.ts";

export interface SharingChange {
  readonly kind: DocumentSharing["kind"];
  /** The members chosen, with `chosen` only. */
  readonly chosenMemberIds: readonly string[];
}

/** Changes who sees a document (docs/documents/decisions/0001-private-until-shared.md). */
export class ShareDocument {
  readonly #writing: Writing;

  constructor(writing: Writing) {
    this.#writing = writing;
  }

  execute(actor: Actor, documentId: string, change: SharingChange): SeenDocument {
    const { seen, documents, transactions, changes, reminders: inStep } = this.#writing;
    const { before, after } = transactions.run(() => {
      const document = seen.findFor(actor, documentId, "share");
      const sharing = sharingOf(change.kind, change.chosenMemberIds);
      this.#checkAllowed(document, sharing);
      if (isSameSharing(document.sharing, sharing)) return { before: document, after: document };
      // Whoever it is hidden from loses their pick, which sharing it again doesn't bring back.
      const reminders = remindersOfThoseShown({ ...document, sharing });
      const changed: Document = { ...document, sharing, reminders };
      documents.changeSharing(actor.familyId, documentId, sharing);
      documents.changeReminders(actor.familyId, documentId, reminders);
      inStep.followSharing(changed, without(this.#audience(document), this.#audience(changed)));
      return { before: document, after: changed };
    });
    if (!isSameSharing(before.sharing, after.sharing)) {
      const sawIt = this.#audience(before);
      const seeIt = this.#audience(after);
      changes.documentHidden(documentId, without(sawIt, seeIt));
      changes.documentShown(documentId, without(seeIt, sawIt));
      changes.documentChanged(
        documentId,
        sawIt.filter((memberId) => seeIt.includes(memberId)),
      );
    }
    return seen.answer(actor, after);
  }

  #audience({ ownerId, sharing }: Document): readonly string[] {
    return audienceOf(ownerId, sharing, this.#writing.members.ids());
  }

  #checkAllowed({ ownerId, sharing: now }: Document, sharing: DocumentSharing): void {
    const { members } = this.#writing;
    if (sharing.kind === "private" && !members.has(ownerId)) {
      throw new InvalidDocument(
        "no-owner",
        "The document's owner was removed, so it has nobody to be private for.",
      );
    }
    if (sharing.kind !== "chosen") return;
    // One chosen already stays allowed: a permission that became none keeps them chosen.
    const chosenNow = now.kind === "chosen" ? now.memberIds : [];
    const allowed = sharing.memberIds.every(
      (memberId) =>
        memberId !== ownerId &&
        (chosenNow.includes(memberId) || members.permissionOfMember(memberId) !== "none"),
    );
    if (!allowed) {
      throw new InvalidDocument(
        "member-not-allowed",
        "A member chosen is the owner, isn't of the family, or may not see Documents.",
      );
    }
  }
}

function without(some: readonly string[], others: readonly string[]): readonly string[] {
  return some.filter((memberId) => !others.includes(memberId));
}
