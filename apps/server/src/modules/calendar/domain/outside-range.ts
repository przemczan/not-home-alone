import type { DateRange } from "./birthdays.ts";
import { addDays, addYears, instantOf, localDateOf } from "./event-time.ts";

// docs/calendar/decisions/0014-outside-calendars.md

const YEARS_BACK = 1;
const YEARS_AHEAD = 2;
const DAY_MS = 24 * 60 * 60 * 1000;
/** How old a calendar's occurrences may get before its file is read again, changed or not. */
const EXPANSION_KEPT_DAYS = 30;
/** Room past the last day shown, so the days ahead don't run out before the file is read again. */
const DAYS_TO_SPARE = EXPANSION_KEPT_DAYS + 2;

/** The days outside events show on now: from 1 year back to 2 years ahead of today in the zone. */
export function outsideDaysShown(now: Date, timeZone: string): DateRange {
  const today = localDateOf(now, timeZone);
  return { from: addYears(today, -YEARS_BACK), to: addYears(today, YEARS_AHEAD) };
}

/** The moments a file's occurrences are worked out for: the days shown in any zone, and to spare. */
export function outsideRangeToExpand(now: Date): { readonly from: Date; readonly to: Date } {
  const shown = outsideDaysShown(now, "UTC");
  return {
    from: instantOf(addDays(shown.from, -2), "UTC"),
    to: instantOf(addDays(shown.to, DAYS_TO_SPARE), "UTC"),
  };
}

/** Whether occurrences worked out then are old enough that the range must move on. */
export function expansionIsOld(expandedAt: Date, now: Date): boolean {
  return now.getTime() - expandedAt.getTime() > EXPANSION_KEPT_DAYS * DAY_MS;
}
