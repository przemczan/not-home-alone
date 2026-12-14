import type { CalendarViewKind } from "@nothomealone/design-system";
import { addDays, utcDay } from "./time.ts";

/** The day `months` months after `day`. */
function monthsAfter(day: string, months: number): string {
  const date = utcDay(day);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + months;
  // The same day of the month, or the month's last: 31 January goes to 28 February.
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(date.getUTCDate(), lastDay)))
    .toISOString()
    .slice(0, 10);
}

const steppers: Record<CalendarViewKind, (date: string, steps: number) => string> = {
  day: (date, steps) => addDays(date, steps),
  week: (date, steps) => addDays(date, steps * 7),
  month: monthsAfter,
  list: monthsAfter,
};

/** The day the view shows after `steps` moves forward (back, when negative) from `date`. */
export function stepDate(view: CalendarViewKind, date: string, steps: number): string {
  return steppers[view](date, steps);
}

/** The Monday of `date`'s week: weeks start on Monday. */
export function weekStart(date: string): string {
  return addDays(date, -((utcDay(date).getUTCDay() + 6) % 7));
}

function monthTitle(date: string, language: string): string {
  return new Intl.DateTimeFormat(language, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(utcDay(date));
}

const titles: Record<CalendarViewKind, (date: string, language: string) => string> = {
  day: (date, language) =>
    new Intl.DateTimeFormat(language, { dateStyle: "full", timeZone: "UTC" }).format(utcDay(date)),
  week: (date, language) => {
    const monday = weekStart(date);
    return new Intl.DateTimeFormat(language, {
      dateStyle: "medium",
      timeZone: "UTC",
    }).formatRange(utcDay(monday), utcDay(addDays(monday, 6)));
  },
  month: monthTitle,
  list: monthTitle,
};

/** The view's heading: "December 2026", "Dec 14 – 20, 2026" or "Monday, December 14, 2026". */
export function viewTitle(view: CalendarViewKind, date: string, language: string): string {
  return titles[view](date, language);
}
