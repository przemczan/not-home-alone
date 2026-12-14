import { birthdayDatesIn, type BirthdayDate } from "./birthdays.ts";
import type { RemindingOccurrence } from "./effective-reminders.ts";
import type { EventFields, EventSeries } from "./event.ts";
import { addDays, dateOf, instantOf, localDateOf } from "./event-time.ts";
import { nextOccurrence, type Occurrence } from "./recurrence.ts";
import {
  isTimedChoice,
  timeOfMinute,
  type DayReminderChoice,
  type ReminderChoice,
} from "./reminder-choices.ts";

// docs/calendar/decisions/0011-reminders-as-built.md: only a member's next reminder moment of an
// item is stored, so these work it out from a moment on.

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/**
 * How far before an occurrence's start its earliest reminder may be: a week, a day's time and a
 * zone's offset at most. An occurrence starting this long after a moment has none before it.
 */
const LOOK_BACK_MS = 8 * DAY_MS;
/** The most occurrences looked at for one next reminder. */
const MAX_OCCURRENCES = 400;
/** How many years ahead a birthday's next reminder is looked for. */
const BIRTHDAY_YEARS = 2;

/** What of an occurrence its reminders' moments depend on. */
export type TimedOccurrence = Pick<EventFields, "startLocal" | "allDay" | "timeZone">;

/** The next reminder of an item: its moment, the occurrence it is of, and every choice due then. */
export interface NextReminder<Of> {
  readonly moment: Date;
  readonly of: Of;
  readonly choices: readonly ReminderChoice[];
}

/**
 * When the choice reminds of the occurrence. A timed one: the occurrence's real start, read in the
 * event's zone, less real minutes, so "1 hour before" is 60 minutes across a daylight-saving
 * change. A day one: the time on the day that many days before its first day, on the member's own
 * wall clock; a time a change skips moves on by the gap, one it repeats is its first.
 */
export function momentOf(
  occurrence: TimedOccurrence,
  choice: ReminderChoice,
  memberZone: string,
): Date {
  if (isTimedChoice(choice)) {
    if (occurrence.timeZone === null) throw new Error("A timed reminder of an all-day occurrence");
    const start = instantOf(occurrence.startLocal, occurrence.timeZone);
    return new Date(start.getTime() - choice.minutesBefore * MINUTE_MS);
  }
  return dayMomentOf(dateOf(occurrence.startLocal), choice, memberZone);
}

/**
 * The series' next reminder after `after` for a member, the choices of each occurrence given by
 * `choicesOf`, or undefined when there is none. Walks the occurrences from 8 days before `after`
 * and stops once one starts more than 8 days past the best moment found, or after 400.
 */
export function nextEventReminder(
  series: EventSeries,
  choicesOf: (occurrence: RemindingOccurrence) => readonly ReminderChoice[],
  memberZone: string,
  after: Date,
): NextReminder<Occurrence> | undefined {
  if (!remindsAtAll(series, choicesOf)) return undefined;
  let best: NextReminder<Occurrence> | undefined;
  let cursor = new Date(after.getTime() - LOOK_BACK_MS);
  for (let looked = 0; looked < MAX_OCCURRENCES; looked += 1) {
    const occurrence = nextOccurrence(series, cursor);
    if (occurrence === undefined) break;
    if (best !== undefined && occurrence.start.getTime() - LOOK_BACK_MS > best.moment.getTime()) {
      break;
    }
    const found = earliestAfter(occurrence, choicesOf(occurrence), memberZone, after);
    if (found !== undefined) best = earlierOf(best, found);
    cursor = occurrence.start;
  }
  return best;
}

/**
 * Whether any occurrence of the series has a choice. An occurrence takes what decides its choices
 * from the series or from one of its changed occurrences, so those answer for all of them; a member
 * who never takes part, or turned their reminders off, skips the walk through up to 400.
 */
function remindsAtAll(
  series: EventSeries,
  choicesOf: (occurrence: RemindingOccurrence) => readonly ReminderChoice[],
): boolean {
  return [series.event, ...series.changedOccurrences].some(
    (fields) => choicesOf(fields).length > 0,
  );
}

/** The birthday's next reminder after `after`, on the member's wall clock, with the date it is of. */
export function nextBirthdayReminder(
  birthday: Pick<BirthdayDate, "day" | "month">,
  choice: DayReminderChoice,
  memberZone: string,
  after: Date,
): NextReminder<string> | undefined {
  const from = localDateOf(new Date(after.getTime() - LOOK_BACK_MS), "UTC");
  const to = addDays(from, BIRTHDAY_YEARS * 366);
  for (const date of birthdayDatesIn(birthday, { from, to })) {
    const moment = dayMomentOf(date, choice, memberZone);
    if (moment > after) return { moment, of: date, choices: [choice] };
  }
  return undefined;
}

function dayMomentOf(date: string, choice: DayReminderChoice, memberZone: string): Date {
  const day = addDays(date, -choice.daysBefore);
  return instantOf(`${day}T${timeOfMinute(choice.minute)}`, memberZone);
}

/** The occurrence's earliest moment after `after`, with every choice due then. */
function earliestAfter(
  occurrence: Occurrence,
  choices: readonly ReminderChoice[],
  memberZone: string,
  after: Date,
): NextReminder<Occurrence> | undefined {
  let found: NextReminder<Occurrence> | undefined;
  for (const choice of choices) {
    const moment = momentOf(occurrence, choice, memberZone);
    if (moment <= after) continue;
    found = earlierOf(found, { moment, of: occurrence, choices: [choice] });
  }
  return found;
}

/** The earlier of the two; at the same moment, the first's with the second's choices too. */
function earlierOf<Of>(
  one: NextReminder<Of> | undefined,
  other: NextReminder<Of>,
): NextReminder<Of> {
  if (one === undefined || other.moment < one.moment) return other;
  if (other.moment > one.moment) return one;
  return { ...one, choices: [...one.choices, ...other.choices] };
}
