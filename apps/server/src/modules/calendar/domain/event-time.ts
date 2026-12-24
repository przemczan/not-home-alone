import { Temporal } from "temporal-polyfill";

// docs/calendar/decisions/0004-time-zones.md: a timed event is local time plus its IANA zone, an
// all-day event is dates. These turn one into the other; nothing else in the module does.

const LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/;
const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/;

/** Whether the text is a real day, `YYYY-MM-DD`. */
export function isLocalDate(text: string): boolean {
  return LOCAL_DATE.test(text) && parses(() => Temporal.PlainDate.from(text));
}

/** Whether the text is a real wall-clock time, `YYYY-MM-DDTHH:mm`. */
export function isLocalDateTime(text: string): boolean {
  return LOCAL_DATE_TIME.test(text) && parses(() => Temporal.PlainDateTime.from(text));
}

/** Whether `Intl` knows the zone, so the event's times can be worked out in it. */
export function isTimeZone(timeZone: string): boolean {
  return parses(() => Temporal.Now.zonedDateTimeISO(timeZone));
}

/**
 * The moment a wall-clock time, or the start of a day, falls on in the zone. A time a clock-forward
 * gap skips moves forward by the gap, and one a clock-back repeats is its first, as RFC 5545 §3.3.5
 * reads them.
 */
export function instantOf(local: string, timeZone: string): Date {
  const zoned = isLocalDate(local)
    ? Temporal.PlainDate.from(local).toZonedDateTime({ timeZone })
    : Temporal.PlainDateTime.from(local).toZonedDateTime(timeZone, {
        disambiguation: "compatible",
      });
  return new Date(zoned.epochMilliseconds);
}

/** The wall-clock time, `YYYY-MM-DDTHH:mm`, the moment shows in the zone. */
export function localOf(instant: Date, timeZone: string): string {
  return wallClockText(
    Temporal.Instant.fromEpochMilliseconds(instant.getTime())
      .toZonedDateTimeISO(timeZone)
      .toPlainDateTime(),
  );
}

/** The day, `YYYY-MM-DD`, the moment falls on in the zone. */
export function localDateOf(instant: Date, timeZone: string): string {
  return Temporal.Instant.fromEpochMilliseconds(instant.getTime())
    .toZonedDateTimeISO(timeZone)
    .toPlainDate()
    .toString();
}

/** How long an event lasts on the wall clock: whole days, then minutes. */
export interface WallClockDuration {
  readonly days: number;
  readonly minutes: number;
}

/**
 * An event's length on its own wall clock, so every occurrence of a series lasts as long on the
 * clock, a daylight-saving change between start and end included. An all-day event's end is its
 * last day, so a one-day event lasts 0 days here.
 */
export function durationOf(event: {
  readonly startLocal: string;
  readonly endLocal: string;
}): WallClockDuration {
  const length = wallClockOf(event.endLocal).since(wallClockOf(event.startLocal), {
    largestUnit: "day",
  });
  return { days: length.days, minutes: length.hours * 60 + length.minutes };
}

/** The local time `duration` after `local`, in the same format, a day or a wall-clock time. */
export function addDuration(local: string, duration: WallClockDuration): string {
  const moved = wallClockOf(local).add({ days: duration.days, minutes: duration.minutes });
  return isLocalDate(local) ? moved.toPlainDate().toString() : wallClockText(moved);
}

/** The day `days` after `date`, `YYYY-MM-DD`. */
export function addDays(date: string, days: number): string {
  return Temporal.PlainDate.from(date).add({ days }).toString();
}

/** The same day `years` later, `YYYY-MM-DD`; 29 February is the 28th in a year without it. */
export function addYears(date: string, years: number): string {
  return Temporal.PlainDate.from(date).add({ years }).toString();
}

/** The ISO weekday, 1 Monday to 7 Sunday, of a day or a wall-clock time. */
export function weekdayOf(local: string): number {
  return wallClockOf(local).dayOfWeek;
}

/** The day of a wall-clock time or a day, `YYYY-MM-DD`. */
export function dateOf(local: string): string {
  return local.slice(0, 10);
}

/** The wall-clock time a day or a time names; a day is its midnight. */
export function wallClockOf(local: string): Temporal.PlainDateTime {
  return isLocalDate(local)
    ? Temporal.PlainDate.from(local).toPlainDateTime()
    : Temporal.PlainDateTime.from(local);
}

/** `YYYY-MM-DDTHH:mm` of a wall-clock time. */
export function wallClockText(time: Temporal.PlainDateTime): string {
  return time.toString({ smallestUnit: "minute" });
}

function parses(read: () => unknown): boolean {
  try {
    read();
    return true;
  } catch {
    return false;
  }
}
