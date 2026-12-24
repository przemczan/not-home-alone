import type { PollKind } from "@nothomealone/contracts";

/** A day, with a time or without, as an instant whose UTC clock reads what the family's does. */
function wallClock(value: string): Date {
  return new Date(value.includes("T") ? `${value}:00Z` : `${value}T00:00:00Z`);
}

/**
 * A poll's option as the parts it may break between: its text; a day, "Fri, Feb 19"; or a day and
 * its time, "Fri, Feb 19," and "7:00 PM". A day in another year than this one names it.
 */
export function optionParts(kind: PollKind, value: string, locale: string): readonly string[] {
  if (kind === "text") return [value];
  const at = wallClock(value);
  const thisYear = at.getUTCFullYear() === new Date().getFullYear();
  const day = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(thisYear ? {} : { year: "numeric" }),
    timeZone: "UTC",
  }).format(at);
  if (kind === "days") return [day];
  const time = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: "UTC" }).format(at);
  return [`${day},`, time];
}

export function optionText(kind: PollKind, value: string, locale: string): string {
  return optionParts(kind, value, locale).join(" ");
}

/** A day's weekday, "Friday"; empty for no day. */
export function weekdayOf(date: string, locale: string): string {
  if (date === "") return "";
  return new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(
    wallClock(date),
  );
}
