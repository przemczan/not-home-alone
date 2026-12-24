import { Temporal } from "temporal-polyfill";
import type { IcalProperty } from "./ical-components.ts";

/** A DATE or DATE-TIME as a file writes it; a date's wall clock is its midnight. */
export interface IcalTime {
  readonly form: "date" | "utc" | "local";
  readonly wallClock: Temporal.PlainDateTime;
  /** The zone the property names for a local time; undefined for a floating one. */
  readonly timeZoneId: string | undefined;
}

/** How long an occurrence lasts: a length on the wall clock, then exact time. */
export interface OccurrenceLength {
  readonly wallClock: Temporal.Duration;
  readonly exactMs: number;
}

/** An RDATE: a start, or a period with a length or an end of its own. */
export interface AddedTime {
  readonly start: IcalTime;
  readonly length?: OccurrenceLength;
  readonly end?: IcalTime;
}

export const NO_WALL_CLOCK_LENGTH = new Temporal.Duration();

const DATE_OR_DATE_TIME = /^(\d{8}(?:T\d{6})?)(Z?)$/;
const UTC_OFFSET = /^([+-])(\d{2})(\d{2})(\d{2})?$/;

/** A property's one time; throws when it isn't one. */
export function timeOf(property: IcalProperty): IcalTime {
  return readTime(property.writtenValue, property);
}

/** The times of an EXDATE, which may list several, or none as some calendars write it. */
export function timesOf(property: IcalProperty): IcalTime[] {
  if (property.writtenValue === "") return [];
  return property.writtenValue.split(",").map((written) => readTime(written.trim(), property));
}

/** The times and periods of an RDATE. */
export function addedTimesOf(property: IcalProperty): AddedTime[] {
  return property.writtenValue.split(",").map((written) => {
    const [start = "", end] = written.trim().split("/");
    if (end === undefined) return { start: readTime(start, property) };
    return end.includes("P")
      ? { start: readTime(start, property), length: readLength(end) }
      : { start: readTime(start, property), end: readTime(end, property) };
  });
}

/** An UNTIL as ical.js gives it, such as 2026-12-24T10:00:00Z; it names no zone. */
export function untilOf(value: string): IcalTime {
  return readTime(value.replaceAll(/[-:]/g, ""), undefined);
}

/** A DURATION: its weeks and days follow the wall clock, the rest is exact (RFC 5545 §3.3.6). */
export function lengthOf(property: IcalProperty): OccurrenceLength {
  return readLength(property.writtenValue);
}

/** A TZOFFSETFROM or TZOFFSETTO, in milliseconds. */
export function utcOffsetOf(property: IcalProperty): number {
  const [, sign, hours, minutes, seconds = "0"] = UTC_OFFSET.exec(property.writtenValue) ?? [];
  if (sign === undefined) throw new RangeError("Not an offset from UTC");
  const size = Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
  return (sign === "-" ? -size : size) * 1000;
}

function readTime(written: string, property: IcalProperty | undefined): IcalTime {
  const [, digits, utc] = DATE_OR_DATE_TIME.exec(written) ?? [];
  if (digits === undefined) throw new RangeError("Not a date or a date-time");
  const wallClock = Temporal.PlainDateTime.from(digits);
  const timeZoneId = property?.parameters["tzid"];
  if (!digits.includes("T")) return { form: "date", wallClock, timeZoneId: undefined };
  if (utc === "Z") return { form: "utc", wallClock, timeZoneId: undefined };
  return {
    form: "local",
    wallClock,
    timeZoneId: typeof timeZoneId === "string" ? timeZoneId.trim() : undefined,
  };
}

function readLength(written: string): OccurrenceLength {
  const duration = Temporal.Duration.from(written);
  if (duration.sign < 0 || duration.years !== 0 || duration.months !== 0) {
    throw new RangeError("Not an event's length");
  }
  const days = duration.weeks * 7 + duration.days;
  return {
    wallClock: Temporal.Duration.from({ days }),
    exactMs: duration.with({ weeks: 0, days: 0 }).total("milliseconds"),
  };
}
