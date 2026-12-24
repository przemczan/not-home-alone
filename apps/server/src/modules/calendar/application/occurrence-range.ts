import type { DateRange } from "../domain/birthdays.ts";
import { CalendarError } from "../domain/errors.ts";
import { addDays, instantOf } from "../domain/event-time.ts";

/** A range of days the list refuses: one that ends before it starts, or one too long. */
export class InvalidOccurrenceRange extends CalendarError {
  override readonly name = "InvalidOccurrenceRange";
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Throws `InvalidOccurrenceRange` for a range of days that ends before it starts, or covers more
 * than the most days.
 */
export function checkedRange(range: DateRange, maxDays: number): void {
  if (range.to < range.from) {
    throw new InvalidOccurrenceRange("The range ends before it starts.");
  }
  const days = (Date.parse(range.to) - Date.parse(range.from)) / DAY_MS + 1;
  if (days > maxDays) {
    throw new InvalidOccurrenceRange(`A range covers at most ${String(maxDays)} days.`);
  }
}

/** The moments the days cover, cut in the zone: from the first one's start to the last one's end. */
export function momentsOf(
  days: DateRange,
  timeZone: string,
): { readonly from: Date; readonly to: Date } {
  return { from: instantOf(days.from, timeZone), to: instantOf(addDays(days.to, 1), timeZone) };
}
