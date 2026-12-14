import { InvalidReminderChoice } from "./errors.ts";

// docs/calendar/decisions/0011-reminders-as-built.md: the reminders a member may choose, as their
// defaults and as their own on an event.

/** The minutes before a timed event's start a member may choose: at start up to 1 week before. */
export const timedMinutesBeforeChoices: readonly number[] = [
  0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080,
];

/** The days before an all-day event or a birthday a member may choose: on the day up to 1 week. */
export const dayDaysBeforeChoices: readonly number[] = [0, 1, 2, 7];

/** The most reminders a member may set on one event. */
export const OWN_REMINDERS_MAX = 3;

const MINUTES_PER_DAY = 24 * 60;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A timed event's reminder: real minutes before its start. */
export interface TimedReminderChoice {
  readonly minutesBefore: number;
}

/** An all-day event's or a birthday's reminder: `daysBefore` its day, at `minute` past midnight on the member's own wall clock. */
export interface DayReminderChoice {
  readonly daysBefore: number;
  /** 0 to 1439. */
  readonly minute: number;
}

export type ReminderChoice = TimedReminderChoice | DayReminderChoice;

/** A member's defaults: each one choice, or null for none. */
export interface ReminderSettings {
  /** For timed events they take part in. */
  readonly timed: TimedReminderChoice | null;
  /** For all-day events they take part in. */
  readonly allDay: DayReminderChoice | null;
  /** For every birthday they see. */
  readonly birthdays: DayReminderChoice | null;
}

/** What a member who never changed their settings has (docs/calendar/decisions/0005-reminders.md). */
export const defaultReminderSettings: ReminderSettings = {
  timed: { minutesBefore: 60 },
  allDay: { daysBefore: 1, minute: 18 * 60 },
  birthdays: { daysBefore: 0, minute: 8 * 60 },
};

export function isTimedChoice(choice: ReminderChoice): choice is TimedReminderChoice {
  return "minutesBefore" in choice;
}

/** A timed choice; throws `InvalidReminderChoice` for minutes not offered. */
export function timedChoice(minutesBefore: number): TimedReminderChoice {
  if (!timedMinutesBeforeChoices.includes(minutesBefore)) {
    throw new InvalidReminderChoice(
      `The minutes before must be one of ${timedMinutesBeforeChoices.join(", ")}.`,
    );
  }
  return { minutesBefore };
}

/** A day choice from `HH:MM`; throws `InvalidReminderChoice` for days not offered or a bad time. */
export function dayChoice(daysBefore: number, time: string): DayReminderChoice {
  if (!dayDaysBeforeChoices.includes(daysBefore)) {
    throw new InvalidReminderChoice(
      `The days before must be one of ${dayDaysBeforeChoices.join(", ")}.`,
    );
  }
  if (!TIME.test(time)) {
    throw new InvalidReminderChoice("The reminder time must be HH:MM, 00:00 to 23:59.");
  }
  return { daysBefore, minute: minuteOfTime(time) };
}

/**
 * A member's own reminders on an event: at most {@link OWN_REMINDERS_MAX}, each different; none
 * turns them off. Throws `InvalidReminderChoice` otherwise.
 */
export function ownChoices(choices: readonly ReminderChoice[]): readonly ReminderChoice[] {
  if (choices.length > OWN_REMINDERS_MAX) {
    throw new InvalidReminderChoice(`At most ${OWN_REMINDERS_MAX} reminders may be set.`);
  }
  for (const choice of choices) {
    if (isTimedChoice(choice)) timedChoice(choice.minutesBefore);
    else checkMinute(choice);
  }
  if (new Set(choices.map(choiceKey)).size !== choices.length) {
    throw new InvalidReminderChoice("The same reminder is chosen twice.");
  }
  return choices;
}

/** Whether the settings are the defaults, which are kept as no row at all. */
export function isDefaultSettings(settings: ReminderSettings): boolean {
  return (
    sameChoice(settings.timed, defaultReminderSettings.timed) &&
    sameChoice(settings.allDay, defaultReminderSettings.allDay) &&
    sameChoice(settings.birthdays, defaultReminderSettings.birthdays)
  );
}

/** `HH:MM` of minutes past midnight. */
export function timeOfMinute(minute: number): string {
  const hours = Math.floor(minute / 60);
  return `${String(hours).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

/** Minutes past midnight of `HH:MM`. */
export function minuteOfTime(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  if (hours === undefined || minutes === undefined) throw new Error(`${time} isn't an HH:MM time`);
  return hours * 60 + minutes;
}

function checkMinute(choice: DayReminderChoice): void {
  dayChoice(choice.daysBefore, "00:00");
  if (!Number.isInteger(choice.minute) || choice.minute < 0 || choice.minute >= MINUTES_PER_DAY) {
    throw new InvalidReminderChoice("The reminder time must be 00:00 to 23:59.");
  }
}

function choiceKey(choice: ReminderChoice): string {
  return isTimedChoice(choice)
    ? `m${choice.minutesBefore}`
    : `d${choice.daysBefore}@${choice.minute}`;
}

function sameChoice(one: ReminderChoice | null, other: ReminderChoice | null): boolean {
  if (one === null || other === null) return one === other;
  return choiceKey(one) === choiceKey(other);
}
