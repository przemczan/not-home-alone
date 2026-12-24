/**
 * The calendar's days and times. A timed event is a moment, shown on the wall clock of the zone
 * the screen shows times in; an all-day event is dates, the same everywhere (docs/calendar/spec.md
 * › Time zones). Dates are `YYYY-MM-DD` and times `HH:mm` on a wall clock, so neither is ever read
 * through the device's own zone by accident: a date is worked on as a UTC day.
 */

/** The zone the device's clock is in. */
export function deviceTimeZone(): string {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** A wall-clock date and time in a zone. */
export interface WallClock {
  /** `YYYY-MM-DD`. */
  readonly date: string;
  /** `HH:mm`. */
  readonly time: string;
}

/** The wall clock in `timeZone` at `instant`. */
export function wallClockIn(instant: Date, timeZone: string): WallClock {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((candidate) => candidate.type === type)?.value ?? "00";
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    time: `${part("hour")}:${part("minute")}`,
  };
}

/** The day it is in `timeZone` at `instant`, `YYYY-MM-DD`. */
export function dayIn(instant: Date, timeZone: string): string {
  return wallClockIn(instant, timeZone).date;
}

/** A `YYYY-MM-DD` date as midnight UTC, so it is worked on and formatted the same everywhere. */
export function utcDay(day: string): Date {
  const [year = 1970, month = 1, date = 1] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date));
}

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** The date `days` days after `day` (before, when negative). */
export function addDays(day: string, days: number): string {
  const date = utcDay(day);
  date.setUTCDate(date.getUTCDate() + days);
  return isoDay(date);
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((utcDay(to).getTime() - utcDay(from).getTime()) / 86_400_000);
}

/** A wall clock as minutes since 1970 on that same clock, to compare and move wall-clock times. */
export function wallMinutes({ date, time }: WallClock): number {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return utcDay(date).getTime() / 60_000 + hours * 60 + minutes;
}

/** The wall clock `minutes` minutes after 1970 on that clock: `wallMinutes`' inverse. */
export function wallClockAt(minutes: number): WallClock {
  const iso = new Date(minutes * 60_000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

/** How many minutes the wall clock in `timeZone` is ahead of UTC at `minutes` after 1970. */
function offsetAt(minutes: number, timeZone: string): number {
  return wallMinutes(wallClockIn(new Date(minutes * 60_000), timeZone)) - minutes;
}

/**
 * The moment the wall clock in `timeZone` shows `clock`. A time the clock skips, as it springs
 * forward, lands just after the gap; a time it shows twice, as it falls back, is the first.
 */
export function instantAt(clock: WallClock, timeZone: string): Date {
  const wanted = wallMinutes(clock);
  // The offsets a day either side: the moment is within 14 hours of `wanted` read as UTC, and
  // no zone changes its offset twice in two days.
  const before = wanted - offsetAt(wanted - 1440, timeZone);
  const after = wanted - offsetAt(wanted + 1440, timeZone);
  const [earlier, later] = before <= after ? [before, after] : [after, before];
  const shows = (minutes: number) => wallMinutes(wallClockIn(new Date(minutes * 60_000), timeZone));
  if (shows(earlier) === wanted) return new Date(earlier * 60_000);
  // Otherwise the later shows it, or, in a gap where neither does, reads it on the offset from
  // before the gap, which lands after it.
  return new Date(later * 60_000);
}

/** A zone as people say it: "New York" for America/New_York, "UTC" for UTC. */
export function zoneName(timeZone: string): string {
  return (timeZone.split("/").at(-1) ?? timeZone).replaceAll("_", " ");
}

/** A day as a heading: "Thursday, December 17, 2026". */
export function formatDayHeading(day: string, language: string): string {
  return new Intl.DateTimeFormat(language, { dateStyle: "full", timeZone: "UTC" }).format(
    utcDay(day),
  );
}

/** From one date to another, both included: "Dec 17 – 19, 2026", or one date alone. */
export function formatDates(start: string, end: string, language: string): string {
  const format = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeZone: "UTC" });
  return start === end
    ? format.format(utcDay(start))
    : format.formatRange(utcDay(start), utcDay(end));
}

/** From one wall-clock `YYYY-MM-DDTHH:mm` to another, as times: "10:00 AM – 11:30 AM", or one alone. */
export function formatWallTimes(start: string, end: string, language: string): string {
  const format = new Intl.DateTimeFormat(language, { timeStyle: "short", timeZone: "UTC" });
  const [from, to] = [start, end].map((time) => format.format(new Date(`${time}:00Z`)));
  return from === to && start === end ? `${from}` : `${from} – ${to}`;
}

/** From one moment to another on the wall clock of `timeZone`: "Dec 17, 2026, 10:00 – 11:00 AM". */
export function formatMoments(
  startsAt: string,
  endsAt: string,
  timeZone: string,
  language: string,
): string {
  return new Intl.DateTimeFormat(language, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).formatRange(new Date(startsAt), new Date(endsAt));
}

/** The time of a moment on the wall clock of `timeZone`: "10:00 AM". */
export function formatTime(instant: string, timeZone: string, language: string): string {
  return new Intl.DateTimeFormat(language, { timeStyle: "short", timeZone }).format(
    new Date(instant),
  );
}
