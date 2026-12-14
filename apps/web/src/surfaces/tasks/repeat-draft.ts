import {
  REPEAT_INTERVAL_MAX,
  REPEAT_TIMES_MAX,
  type RepeatEnd,
  type RepeatUnit,
  type TaskRepeat,
} from "@nothomealone/contracts";
import { isoWeekdayOf, localDate } from "./repeat-summary.ts";

/** A task's repeat as the form holds it: numbers as typed, and the details of every unit. */
export interface RepeatDraft {
  /** The unit, or "" for a task that doesn't repeat. */
  readonly unit: RepeatUnit | "";
  readonly interval: string;
  /** ISO weekdays, 1 Monday to 7 Sunday, in order. */
  readonly weekdays: readonly number[];
  readonly dayOfMonth: string;
  readonly ends: RepeatEnd["kind"];
  /** `YYYY-MM-DD`, or "" while none is chosen. */
  readonly endDate: string;
  readonly times: string;
}

export const noRepeat: RepeatDraft = {
  unit: "",
  interval: "1",
  weekdays: [],
  dayOfMonth: "1",
  ends: "never",
  endDate: "",
  times: "10",
};

export function repeatDraftOf(repeat: TaskRepeat | null): RepeatDraft {
  if (repeat === null) return noRepeat;
  return {
    unit: repeat.unit,
    interval: String(repeat.interval),
    weekdays: repeat.unit === "week" ? repeat.weekdays.toSorted((a, b) => a - b) : [],
    dayOfMonth: repeat.unit === "month" ? String(repeat.dayOfMonth) : noRepeat.dayOfMonth,
    ends: repeat.ends.kind,
    endDate: repeat.ends.kind === "on" ? repeat.ends.date : noRepeat.endDate,
    times: repeat.ends.kind === "after" ? String(repeat.ends.times) : noRepeat.times,
  };
}

/**
 * Switches the unit. Weeks start on the due date's weekday and months on its day, where the first
 * copy falls; "doesn't repeat" forgets the rest.
 */
export function withUnit(draft: RepeatDraft, unit: RepeatUnit | "", dueDate: string): RepeatDraft {
  switch (unit) {
    case "":
      return noRepeat;
    case "week":
      return { ...draft, unit, weekdays: [isoWeekdayOf(dueDate)] };
    case "month":
      return { ...draft, unit, dayOfMonth: String(localDate(dueDate).getDate()) };
    default:
      return { ...draft, unit };
  }
}

/** Chooses a weekday or leaves it out; the last one stays, as a weekly repeat needs one. */
export function toggleWeekday(draft: RepeatDraft, weekday: number): RepeatDraft {
  if (!draft.weekdays.includes(weekday)) {
    return { ...draft, weekdays: [...draft.weekdays, weekday].toSorted((a, b) => a - b) };
  }
  if (draft.weekdays.length === 1) return draft;
  return { ...draft, weekdays: draft.weekdays.filter((chosen) => chosen !== weekday) };
}

/** The repeat as it is sent, or null for none. The inputs' bounds keep the numbers in range. */
export function repeatOf(draft: RepeatDraft): TaskRepeat | null {
  if (draft.unit === "") return null;
  const interval = whole(draft.interval, REPEAT_INTERVAL_MAX);
  const ends = endOf(draft);
  switch (draft.unit) {
    case "week":
      return { unit: "week", interval, weekdays: [...draft.weekdays], ends };
    case "month":
      return { unit: "month", interval, dayOfMonth: whole(draft.dayOfMonth, 31), ends };
    default:
      return { unit: draft.unit, interval, ends };
  }
}

function endOf(draft: RepeatDraft): RepeatEnd {
  switch (draft.ends) {
    case "never":
      return { kind: "never" };
    case "on":
      // The end date's input is required, so it is empty only if the browser let it through.
      return draft.endDate === "" ? { kind: "never" } : { kind: "on", date: draft.endDate };
    default:
      return { kind: "after", times: whole(draft.times, REPEAT_TIMES_MAX) };
  }
}

/** A typed number as a whole number from 1 to `max`. */
function whole(text: string, max: number): number {
  return Math.min(max, Math.max(1, Math.trunc(Number(text)) || 1));
}

/** Whether two repeats are the same rule, whatever the order of their weekdays. */
export function sameRepeat(a: TaskRepeat | null, b: TaskRepeat | null): boolean {
  return ruleKey(a) === ruleKey(b);
}

function ruleKey(repeat: TaskRepeat | null): string {
  if (repeat === null) return "";
  const { ends } = repeat;
  return JSON.stringify([
    repeat.unit,
    repeat.interval,
    repeat.unit === "week" ? repeat.weekdays.toSorted((a, b) => a - b) : null,
    repeat.unit === "month" ? repeat.dayOfMonth : null,
    ends.kind,
    ends.kind === "on" ? ends.date : null,
    ends.kind === "after" ? ends.times : null,
  ]);
}
