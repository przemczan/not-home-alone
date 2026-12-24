import { audienceOf } from "./access.ts";
import { monthsFrom } from "./calendar-day.ts";
import type { Document } from "./document.ts";
import { InvalidDocument } from "./errors.ts";

/** docs/documents/spec.md, Reminders: how long before the date a document may remind. */
export const REMINDER_CHOICES = [
  "on-the-day",
  "1-day",
  "3-days",
  "1-week",
  "2-weeks",
  "1-month",
  "2-months",
  "3-months",
  "6-months",
] as const;
export type ReminderChoice = (typeof REMINDER_CHOICES)[number];

/** docs/documents/spec.md, Reminders: how many choices a document has at most. */
export const REMINDER_CHOICES_MAX = 5;

/** The hour of the reminders, on the clock of the member reminded. */
export const REMINDER_HOUR = 8;

/** When a document reminds, and whom besides its owner. */
export interface DocumentReminders {
  /** The latest reminder first, as `REMINDER_CHOICES` has them; none for no reminders. */
  readonly choices: readonly ReminderChoice[];
  /** The members picked, each shown the document and never its owner. */
  readonly memberIds: readonly string[];
}

/** What a document added starts with. */
export const DEFAULT_REMINDERS: DocumentReminders = {
  choices: ["1-week", "1-month"],
  memberIds: [],
};

const TIME_BEFORE: Record<ReminderChoice, { readonly days: number } | { readonly months: number }> =
  {
    "on-the-day": { days: 0 },
    "1-day": { days: 1 },
    "3-days": { days: 3 },
    "1-week": { days: 7 },
    "2-weeks": { days: 14 },
    "1-month": { months: 1 },
    "2-months": { months: 2 },
    "3-months": { months: 3 },
    "6-months": { months: 6 },
  };

/** The day a choice reminds on, for a document's date. */
export function reminderDay(expiresOn: string, choice: ReminderChoice): string {
  const before = TIME_BEFORE[choice];
  if ("months" in before) return monthsFrom(expiresOn, -before.months);
  const day = new Date(`${expiresOn}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - before.days);
  return day.toISOString().slice(0, 10);
}

/** The choices in their order, once they are found to be few enough and none given twice. */
export function reminderChoicesOf(choices: readonly ReminderChoice[]): readonly ReminderChoice[] {
  const chosen = new Set(choices);
  if (chosen.size !== choices.length || choices.length > REMINDER_CHOICES_MAX) {
    throw new InvalidDocument(
      "reminder-choices-not-allowed",
      `A document has up to ${String(REMINDER_CHOICES_MAX)} reminders, none of them twice.`,
    );
  }
  return REMINDER_CHOICES.filter((choice) => chosen.has(choice));
}

export function isSameReminders(one: DocumentReminders, other: DocumentReminders): boolean {
  return isSameSet(one.choices, other.choices) && isSameSet(one.memberIds, other.memberIds);
}

/** The document's reminders without the picks of members it is no longer shown to. */
export function remindersOfThoseShown({
  ownerId,
  sharing,
  reminders,
}: Pick<Document, "ownerId" | "sharing" | "reminders">): DocumentReminders {
  return { ...reminders, memberIds: audienceOf(ownerId, sharing, reminders.memberIds) };
}

function isSameSet(one: readonly string[], other: readonly string[]): boolean {
  return one.length === other.length && one.every((each) => other.includes(each));
}
