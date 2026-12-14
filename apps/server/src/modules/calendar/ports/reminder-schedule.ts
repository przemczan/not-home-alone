import type { ReminderChoice } from "../domain/reminder-choices.ts";

/** What an event's reminder says: the occurrence's title and its day, with its time when timed. */
export interface EventReminderParams {
  readonly kind: "event";
  readonly event: string;
  /** The occurrence's day, `YYYY-MM-DD`: its first one for an all-day event. */
  readonly date: string;
  /** A timed occurrence's start on the member's wall clock, `HH:MM`; null for an all-day one. */
  readonly time: string | null;
  /** Whether it is a Birthday event, reminded of as a birthday. */
  readonly birthday: boolean;
  /** A Birthday event's age turned, when its year is known. */
  readonly age: number | null;
}

/** What a profile birthday's reminder says. */
export interface BirthdayReminderParams {
  readonly kind: "birthday";
  readonly name: string;
  readonly date: string;
  readonly age: number | null;
}

/** One member's next reminder of an item: its moment in UTC, what it says and where it leads. */
export interface CalendarReminder {
  readonly memberId: string;
  readonly moment: Date;
  readonly params: EventReminderParams | BirthdayReminderParams;
  /** The app's path the notification opens. */
  readonly link: string;
  /** The choices due at the moment, every one tied at it. */
  readonly choices: readonly ReminderChoice[];
}

/** Where the calendar's reminders are stored, inside the caller's transaction. */
export interface ReminderSchedule {
  /**
   * Replaces the item's reminders with these, every member's, or only these members' when
   * `memberIds` is given; the others' stay.
   */
  replace(
    itemId: string,
    reminders: readonly CalendarReminder[],
    memberIds?: readonly string[],
  ): void;
  /** Removes the item's reminders, every member's, or only these members'. */
  remove(itemId: string, memberIds?: readonly string[]): void;
}
