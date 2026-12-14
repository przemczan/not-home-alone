import {
  REPEAT_INTERVAL_MAX,
  REPEAT_TIMES_MAX,
  type Repeat,
  type RepeatEnd,
  type RepeatUnit,
} from "@nothomealone/contracts";
import { isoWeekdayOf, localDate } from "./repeat-summary.ts";

/** A task's or an event's repeat as a form holds it: numbers as typed, and the details of every unit. */
export interface RepeatDraft {
  /** The unit, or "" for one that doesn't repeat. */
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

export function repeatDraftOf(repeat: Repeat | null): RepeatDraft {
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
 * Switches the unit. Weeks start on the first date's weekday (a task's due date, an event's start)
 * and months on its day, where the first copy or occurrence falls; "doesn't repeat" forgets the
 * rest.
 */
export function withUnit(
  draft: RepeatDraft,
  unit: RepeatUnit | "",
  firstDate: string,
): RepeatDraft {
  switch (unit) {
    case "":
      return noRepeat;
    case "week":
      return { ...draft, unit, weekdays: [isoWeekdayOf(firstDate)] };
    case "month":
      return { ...draft, unit, dayOfMonth: String(localDate(firstDate).getDate()) };
    default:
      return { ...draft, unit };
  }
}

/**
 * Keeps a repeat on its first date when that moves, as an event's must be (the iCal feed needs it):
 * a weekly repeat swaps the old date's weekday for the new one's, a monthly one takes the new day.
 * A date not yet whole (`""`) changes nothing.
 */
export function withFirstDate(draft: RepeatDraft, before: string, after: string): RepeatDraft {
  if (after === "" || after === before) return draft;
  switch (draft.unit) {
    case "week": {
      const kept =
        before === ""
          ? draft.weekdays
          : draft.weekdays.filter((day) => day !== isoWeekdayOf(before));
      const weekday = isoWeekdayOf(after);
      return {
        ...draft,
        weekdays: kept.includes(weekday) ? kept : [...kept, weekday].toSorted((a, b) => a - b),
      };
    }
    case "month":
      return { ...draft, dayOfMonth: String(localDate(after).getDate()) };
    default:
      return draft;
  }
}

/** Chooses a weekday or leaves it out; the last one stays, as a weekly repeat needs one. */
export function toggleWeekday(
  draft: RepeatDraft,
  weekday: number,
  /** A weekday that must stay chosen, as an event's start's. */
  kept?: number,
): RepeatDraft {
  if (!draft.weekdays.includes(weekday)) {
    return { ...draft, weekdays: [...draft.weekdays, weekday].toSorted((a, b) => a - b) };
  }
  if (draft.weekdays.length === 1 || weekday === kept) return draft;
  return { ...draft, weekdays: draft.weekdays.filter((chosen) => chosen !== weekday) };
}

/** The repeat as it is sent, or null for none. The inputs' bounds keep the numbers in range. */
export function repeatOf(draft: RepeatDraft): Repeat | null {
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
export function sameRepeat(a: Repeat | null, b: Repeat | null): boolean {
  return ruleKey(a) === ruleKey(b);
}

function ruleKey(repeat: Repeat | null): string {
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
