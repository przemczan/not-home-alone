import type { Document } from "../domain/document.ts";
import { REMINDER_HOUR, reminderDay } from "../domain/reminders.ts";
import type { Clock } from "../ports/clock.ts";
import type { DocumentRepository, ListedDocument } from "../ports/document-repository.ts";
import type { MemberTime } from "../ports/member-time.ts";
import type { Members } from "../ports/members.ts";
import type { DocumentReminder, ReminderSchedule } from "../ports/reminder-schedule.ts";

type RemindedDocument = Pick<
  ListedDocument,
  "id" | "ownerId" | "title" | "expiresOn" | "reminders"
>;

/**
 * Keeps each document's reminders to send in step with its date, title, choices and whom it
 * reminds (docs/documents/decisions/0006-reminders.md). Every call runs inside the caller's
 * transaction, so the reminders roll back with the change they follow.
 */
export class RemindersInStep {
  readonly #documents: Pick<DocumentRepository, "list">;
  readonly #schedule: ReminderSchedule;
  readonly #members: Pick<Members, "ids">;
  readonly #time: MemberTime;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly documents: Pick<DocumentRepository, "list">;
    readonly schedule: ReminderSchedule;
    readonly members: Pick<Members, "ids">;
    readonly time: MemberTime;
    readonly clock: Clock;
  }) {
    this.#documents = dependencies.documents;
    this.#schedule = dependencies.schedule;
    this.#members = dependencies.members;
    this.#time = dependencies.time;
    this.#clock = dependencies.clock;
  }

  /** Stores the reminders of a document as it is now. */
  follow(document: Document): void {
    this.followListed({ ...document, expiresOn: document.current.expiresOn });
  }

  /** `follow`, for a listed document; `familyMemberIds` are those still of the family. */
  followListed(document: RemindedDocument, familyMemberIds = this.#members.ids()): void {
    const reminded = [document.ownerId, ...document.reminders.memberIds].filter((memberId) =>
      familyMemberIds.includes(memberId),
    );
    this.#schedule.replace(
      document.id,
      reminded.flatMap((memberId) => this.#remindersFor(document, memberId)),
    );
  }

  /** `follow`, after a change of content: a new date also takes back what was sent of the old one. */
  followContent(before: Document, after: Document): void {
    this.follow(after);
    if (before.current.expiresOn !== after.current.expiresOn) this.#schedule.withdrawSent(after.id);
  }

  /** `follow`, after a change of who sees it, which those who no longer do hear nothing more of. */
  followSharing(after: Document, hiddenFrom: readonly string[]): void {
    this.follow(after);
    if (hiddenFrom.length > 0) this.#schedule.withdrawSent(after.id, hiddenFrom);
  }

  /** Ends everything about a deleted document. */
  end(documentId: string): void {
    this.#schedule.replace(documentId, []);
    this.#schedule.withdrawSent(documentId);
  }

  /** Re-times the documents that remind any of the members, whose time zones changed. */
  followMembersTime(familyId: string, memberIds: readonly string[]): void {
    for (const document of this.#documents.list(familyId)) {
      const reminded = [document.ownerId, ...document.reminders.memberIds];
      if (reminded.some((memberId) => memberIds.includes(memberId))) this.followListed(document);
    }
  }

  #remindersFor(
    { title, expiresOn, reminders }: RemindedDocument,
    memberId: string,
  ): readonly DocumentReminder[] {
    // Every moment of an expired document is past, and one of the year 0 has days before it that
    // aren't `YYYY-MM-DD`.
    if (expiresOn === null || expiresOn < this.#time.today(memberId)) return [];
    const now = this.#clock.now();
    return reminders.choices
      .map((choice): DocumentReminder => {
        const day = reminderDay(expiresOn, choice);
        const moment = this.#time.momentAt(day, REMINDER_HOUR, memberId);
        return { memberId, moment, title, choice, expiresOn };
      })
      .filter(({ moment }) => moment > now);
  }
}
