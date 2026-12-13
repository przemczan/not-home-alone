/**
 * The schedule of a repeat rule, on plain `YYYY-MM-DD` dates with no time or zone
 * (docs/tasks/decisions/0010-recurring-as-built.md).
 */

/** How often a series repeats; the anchor date fixes its grid. */
export type RepeatRule =
  | { readonly unit: "day"; readonly interval: number }
  /** ISO weekdays, 1 Monday to 7 Sunday; weeks start on Monday. */
  | { readonly unit: "week"; readonly interval: number; readonly weekdays: readonly number[] }
  /** A day past the month's end falls on its last day. */
  | { readonly unit: "month"; readonly interval: number; readonly dayOfMonth: number }
  /** On the anchor's month and day; 29 February falls on 28 February in other years. */
  | { readonly unit: "year"; readonly interval: number };

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * The first date of the rule's schedule strictly after `after`. The schedule is counted from
 * `anchor`: every N days from it, every N weeks from its Monday, every N months from its month,
 * every N years from its year. It runs both ways, so an `after` before the anchor still lands on
 * the grid.
 */
export function nextScheduleDate(rule: RepeatRule, anchor: string, after: string): string {
  switch (rule.unit) {
    case "day":
      return nextDay(rule.interval, anchor, after);
    case "week":
      return nextWeekday(rule.interval, rule.weekdays, anchor, after);
    case "month":
      return nextMonthDay(rule.interval, rule.dayOfMonth, anchor, after);
  }
  return nextYearDay(rule.interval, anchor, after);
}

function nextDay(interval: number, anchor: string, after: string): string {
  const start = dayNumber(anchor);
  const steps = Math.floor((dayNumber(after) - start) / interval) + 1;
  return dateOfDayNumber(start + steps * interval);
}

function nextWeekday(
  interval: number,
  weekdays: readonly number[],
  anchor: string,
  after: string,
): string {
  const anchorMonday = mondayOf(dayNumber(anchor));
  const first = dayNumber(after) + 1;
  // Every schedule week holds a chosen weekday, so one span of N weeks past the start reaches it.
  for (let day = first; day < first + 7 * (interval + 1); day += 1) {
    const weeksFromAnchor = Math.floor((day - anchorMonday) / 7);
    if (modulo(weeksFromAnchor, interval) === 0 && weekdays.includes(isoWeekday(day))) {
      return dateOfDayNumber(day);
    }
  }
  throw new Error("A weekly rule has no weekday");
}

function nextMonthDay(interval: number, dayOfMonth: number, anchor: string, after: string): string {
  const anchorMonth = monthNumber(parse(anchor));
  const afterDate = parse(after);
  // The month of `after` may already be past the day; two spans of N months always reach one.
  for (let month = monthNumber(afterDate); ; month += 1) {
    if (modulo(month - anchorMonth, interval) !== 0) continue;
    const year = Math.floor(month / 12);
    const monthOfYear = modulo(month, 12) + 1;
    const date = format(year, monthOfYear, Math.min(dayOfMonth, daysInMonth(year, monthOfYear)));
    if (date > after) return date;
  }
}

function nextYearDay(interval: number, anchor: string, after: string): string {
  const start = parse(anchor);
  for (let year = parse(after).year; ; year += 1) {
    if (modulo(year - start.year, interval) !== 0) continue;
    const date = format(year, start.month, Math.min(start.day, daysInMonth(year, start.month)));
    if (date > after) return date;
  }
}

interface PlainDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

function parse(date: string): PlainDate {
  const [year, month, day] = date.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    throw new Error(`${JSON.stringify(date)} isn't a YYYY-MM-DD date`);
  }
  return { year, month, day };
}

function format(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Days since 1970-01-01, so plain dates add and compare as numbers. */
function dayNumber(date: string): number {
  const { year, month, day } = parse(date);
  return Date.UTC(year, month - 1, day) / MILLISECONDS_PER_DAY;
}

function dateOfDayNumber(days: number): string {
  const date = new Date(days * MILLISECONDS_PER_DAY);
  return format(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** 1 Monday to 7 Sunday; 1970-01-01 was a Thursday. */
function isoWeekday(days: number): number {
  return modulo(days + 3, 7) + 1;
}

function mondayOf(days: number): number {
  return days - (isoWeekday(days) - 1);
}

function monthNumber(date: PlainDate): number {
  return date.year * 12 + (date.month - 1);
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** A remainder that is never negative, so the grid runs before the anchor too. */
function modulo(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}
