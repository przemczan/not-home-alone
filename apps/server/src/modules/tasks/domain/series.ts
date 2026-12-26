import { InvalidRepeat } from "./errors.ts";
import { nextScheduleDate, type RepeatRule } from "./recurrence.ts";

export const REPEAT_INTERVAL_MAX = 99;
export const REPEAT_TIMES_MAX = 999;

/** How a series ends: never, after its last day, or once it made a number of copies. */
export type RepeatEnd =
  | { readonly kind: "never" }
  /** No copy is due after `date`. */
  | { readonly kind: "on"; readonly date: string }
  /** `times` copies in all, the first included. */
  | { readonly kind: "after"; readonly times: number };

/** How a task repeats and how its series ends, as a task shows it and an edit sets it. */
export type Repeat = RepeatRule & { readonly ends: RepeatEnd };

/**
 * A recurring task's series (docs/tasks/decisions/0002-recurring-tasks.md): its rule, the date its
 * schedule is counted from, and how many copies it made. Each copy is a task of its own pointing
 * at the series; at most one is open, but for a changed copy an undo kept.
 */
export interface Series {
  readonly id: string;
  readonly familyId: string;
  /** The member who made the series; its copies keep their own owner. */
  readonly ownerId: string;
  readonly repeat: Repeat;
  /** The first copy's due date, or the copy's whose edit last changed the repeat. */
  readonly anchorDate: string;
  /** Copies made since the anchor, the anchor's own included, which an "after N times" end counts. */
  readonly copiesMade: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/**
 * A new series for a task due on `dueDate`, its first copy. Throws `InvalidRepeat` for a task with
 * no due date and for a rule or end the rules refuse.
 */
export function newSeries(
  ids: { readonly id: string; readonly familyId: string; readonly ownerId: string },
  repeat: Repeat,
  dueDate: string | null,
  at: Date,
): Series {
  const anchorDate = checkedAnchor(repeat, dueDate);
  return {
    ...ids,
    repeat: normalized(repeat),
    anchorDate,
    copiesMade: 1,
    createdAt: at,
    updatedAt: at,
  };
}

/**
 * The series repeating by a new rule from the copy due on `dueDate`: the schedule and the count of
 * an "after N times" end start again at that copy, so the change applies from the next copy.
 */
export function reruled(series: Series, repeat: Repeat, dueDate: string | null, at: Date): Series {
  const anchorDate = checkedAnchor(repeat, dueDate);
  return { ...series, repeat: normalized(repeat), anchorDate, copiesMade: 1, updatedAt: at };
}

/** Whether two repeats are the same rule and end, whatever the order their weekdays were named in. */
export function sameRepeat(a: Repeat, b: Repeat): boolean {
  return JSON.stringify(normalized(a)) === JSON.stringify(normalized(b));
}

/**
 * The next copy's due date: the first schedule date strictly after the later of the current copy's
 * due date and today, so a chore done late leaves no overdue copies and one done early doesn't
 * bring the next forward. Null once the series is over: it made its last copy, or the next date is
 * past its end.
 */
export function nextCopyDue(series: Series, currentDue: string, today: string): string | null {
  const { ends } = series.repeat;
  if (ends.kind === "after" && series.copiesMade >= ends.times) return null;
  const after = currentDue > today ? currentDue : today;
  const due = nextScheduleDate(series.repeat, series.anchorDate, after);
  if (ends.kind === "on" && due > ends.date) return null;
  return due;
}

/** The series once it made one more copy. */
export function withCopyMade(series: Series, at: Date): Series {
  return { ...series, copiesMade: series.copiesMade + 1, updatedAt: at };
}

/** The series once a copy it made was taken back. */
export function withCopyTakenBack(series: Series, at: Date): Series {
  return { ...series, copiesMade: Math.max(series.copiesMade - 1, 1), updatedAt: at };
}

/** Throws `InvalidRepeat` unless a task due on `dueDate` may repeat so; answers its anchor. */
function checkedAnchor(repeat: Repeat, dueDate: string | null): string {
  if (dueDate === null) throw new InvalidRepeat("A repeating task needs a due date.");
  checkRule(repeat);
  if (repeat.ends.kind === "on" && repeat.ends.date < dueDate) {
    throw new InvalidRepeat("A repeat can't end before the task's due date.");
  }
  if (repeat.ends.kind === "after" && !isWholeIn(repeat.ends.times, 1, REPEAT_TIMES_MAX)) {
    throw new InvalidRepeat(`A repeat ends after 1 to ${String(REPEAT_TIMES_MAX)} times.`);
  }
  return dueDate;
}

/** The repeat with only its unit's fields, in a fixed key order, and its weekdays in order. */
function normalized(repeat: Repeat): Repeat {
  const ends: RepeatEnd =
    repeat.ends.kind === "on"
      ? { kind: "on", date: repeat.ends.date }
      : repeat.ends.kind === "after"
        ? { kind: "after", times: repeat.ends.times }
        : { kind: "never" };
  switch (repeat.unit) {
    case "day":
    case "year":
      return { unit: repeat.unit, interval: repeat.interval, ends };
    case "week":
      return {
        unit: "week",
        interval: repeat.interval,
        weekdays: [...new Set(repeat.weekdays)].toSorted((a, b) => a - b),
        ends,
      };
  }
  return { unit: "month", interval: repeat.interval, dayOfMonth: repeat.dayOfMonth, ends };
}

function checkRule(rule: RepeatRule): void {
  if (!isWholeIn(rule.interval, 1, REPEAT_INTERVAL_MAX)) {
    throw new InvalidRepeat(`A repeat is every 1 to ${String(REPEAT_INTERVAL_MAX)} units.`);
  }
  if (rule.unit === "week") {
    if (rule.weekdays.length === 0) {
      throw new InvalidRepeat("A weekly repeat needs at least one weekday.");
    }
    if (!rule.weekdays.every((day) => isWholeIn(day, 1, 7))) {
      throw new InvalidRepeat("A weekday is 1, Monday, to 7, Sunday.");
    }
  }
  if (rule.unit === "month" && !isWholeIn(rule.dayOfMonth, 1, 31)) {
    throw new InvalidRepeat("A day of the month is 1 to 31.");
  }
}

function isWholeIn(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}
