import { audienceOf, isShownTo } from "../domain/access.ts";
import type { Document } from "../domain/document.ts";
import { InvalidDocument } from "../domain/errors.ts";
import {
  isSameReminders,
  reminderChoicesOf,
  type DocumentReminders,
  type ReminderChoice,
} from "../domain/reminders.ts";
import type { Actor } from "./actor.ts";
import type { SeenDocument } from "./seen-documents.ts";
import type { Writing } from "./writing.ts";

export interface RemindersChange {
  readonly choices: readonly ReminderChoice[];
  /** The members picked besides the owner. */
  readonly memberIds: readonly string[];
}

/** Changes when a document reminds and whom (docs/documents/decisions/0006-reminders.md). */
export class ChangeDocumentReminders {
  readonly #writing: Writing;

  constructor(writing: Writing) {
    this.#writing = writing;
  }

  execute(actor: Actor, documentId: string, change: RemindersChange): SeenDocument {
    const { seen, documents, members, transactions, changes, reminders: inStep } = this.#writing;
    const { before, after } = transactions.run(() => {
      const document = seen.findFor(actor, documentId, "remind");
      const reminders: DocumentReminders = {
        choices: reminderChoicesOf(change.choices),
        memberIds: [...new Set(change.memberIds)],
      };
      this.#checkAllowed(document, reminders.memberIds);
      const changed: Document = { ...document, reminders };
      if (!isSameReminders(document.reminders, reminders)) {
        documents.changeReminders(actor.familyId, documentId, reminders);
        inStep.follow(changed);
      }
      return { before: document, after: changed };
    });
    if (!isSameReminders(before.reminders, after.reminders)) {
      changes.documentChanged(documentId, audienceOf(after.ownerId, after.sharing, members.ids()));
    }
    return seen.answer(actor, after);
  }

  #checkAllowed(document: Document, memberIds: readonly string[]): void {
    const { members } = this.#writing;
    // One picked already stays allowed: a permission that became none keeps the pick.
    const allowed = memberIds.every(
      (memberId) =>
        memberId !== document.ownerId &&
        isShownTo(document, memberId) &&
        (document.reminders.memberIds.includes(memberId) ||
          members.permissionOfMember(memberId) !== "none"),
    );
    if (!allowed) {
      throw new InvalidDocument(
        "member-not-allowed",
        "A member picked is the owner, or may not see this document.",
      );
    }
  }
}
