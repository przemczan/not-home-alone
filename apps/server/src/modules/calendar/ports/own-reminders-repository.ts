import type { ReminderChoice } from "../domain/reminder-choices.ts";

/**
 * Each member's own reminders on a series, kept for every occurrence of it; an empty list turns
 * them off. Every call names one member's row, as nobody writes another's.
 */
export interface OwnRemindersRepository {
  /** The member's own choices on the series, or undefined while they use their defaults. */
  find(familyId: string, eventId: string, memberId: string): readonly ReminderChoice[] | undefined;
  /** Every member's own choices on the series, by member. */
  forEvent(familyId: string, eventId: string): ReadonlyMap<string, readonly ReminderChoice[]>;
  set(
    familyId: string,
    eventId: string,
    memberId: string,
    choices: readonly ReminderChoice[],
    at: Date,
  ): void;
  /** Takes the member back to their defaults on the series. */
  delete(familyId: string, eventId: string, memberId: string): void;
  /** Copies every member's row of one series to another, such as the new series of a split. */
  copyToSeries(familyId: string, fromEventId: string, toEventId: string, at: Date): void;
}
