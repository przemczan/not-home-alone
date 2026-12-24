import type { ReminderChoice } from "../domain/reminders.ts";

/** One reminder of a document to send, with all its text may tell (docs/documents/spec.md, Reminders). */
export interface DocumentReminder {
  readonly memberId: string;
  readonly moment: Date;
  readonly title: string;
  /** How long before the date it is. */
  readonly choice: ReminderChoice;
  readonly expiresOn: string;
}

/** The platform's reminders and notifications of documents, written in the caller's transaction. */
export interface ReminderSchedule {
  /** Replaces every reminder still to send of the document. */
  replace(documentId: string, reminders: readonly DocumentReminder[]): void;
  /** Takes back the notifications sent about it: these members', or everyone's when left out. */
  withdrawSent(documentId: string, memberIds?: readonly string[]): void;
}
