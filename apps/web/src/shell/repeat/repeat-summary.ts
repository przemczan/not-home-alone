import type { Repeat, RepeatEnd } from "@nothomealone/contracts";
import type { TFunction } from "i18next";

/**
 * A `YYYY-MM-DD` day as a local Date at midnight. The day is a wall-clock date, so it is read as
 * it is, never moved between time zones.
 */
export function localDate(day: string): Date {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
}

/** A day as the language writes it: "Dec 14, 2026". */
export function formatDay(day: string, language: string): string {
  return new Intl.DateTimeFormat(language, { dateStyle: "medium" }).format(localDate(day));
}

/** The ISO weekday of a `YYYY-MM-DD` day: 1 Monday to 7 Sunday. */
export function isoWeekdayOf(day: string): number {
  return localDate(day).getDay() || 7;
}

/** The weekdays' short names in the language, Monday first: "Mon" to "Sun". */
export function weekdayNames(language: string): readonly string[] {
  const format = new Intl.DateTimeFormat(language, { weekday: "short" });
  // 1 January 2024 was a Monday.
  return Array.from({ length: 7 }, (_, index) => format.format(new Date(2024, 0, 1 + index)));
}

/** How a task or an event repeats, in words, in the common namespace: "Every 2 weeks on Mon, Thu until Dec 31, 2026". */
export function repeatSummary(repeat: Repeat, t: TFunction<"common">, language: string): string {
  return withEnd(ruleText(repeat, t, language), repeat.ends, t, language);
}

function ruleText(repeat: Repeat, t: TFunction<"common">, language: string): string {
  const count = repeat.interval;
  switch (repeat.unit) {
    case "day":
      return t("repeat.every.day", { count });
    case "week": {
      const names = weekdayNames(language);
      const weekdays = new Intl.ListFormat(language, { type: "unit", style: "short" }).format(
        repeat.weekdays.toSorted((a, b) => a - b).map((weekday) => names[weekday - 1] ?? ""),
      );
      return t("repeat.every.week", { count, weekdays });
    }
    case "month":
      return t("repeat.every.month", { count, day: repeat.dayOfMonth });
    default:
      return t("repeat.every.year", { count });
  }
}

function withEnd(rule: string, ends: RepeatEnd, t: TFunction<"common">, language: string): string {
  switch (ends.kind) {
    case "never":
      return rule;
    case "on":
      return t("repeat.until", { rule, date: formatDay(ends.date, language) });
    default:
      return t("repeat.times", { rule, count: ends.times });
  }
}
