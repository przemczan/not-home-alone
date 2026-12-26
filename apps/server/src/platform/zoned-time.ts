/**
 * Local dates and times in a time zone, such as for the daily backup: Node has no zoned-time
 * arithmetic, so these read the zone's wall clock through `Intl` and search around it.
 */

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/**
 * The wall clock in the zone at `instant`, as milliseconds of the same wall clock read as UTC;
 * minus `instant`, the zone's offset then.
 */
export function wallClockMs(instant: number, timeZone: string): number {
  const parts: Record<string, number> = {};
  for (const part of formatterFor(timeZone).formatToParts(instant)) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  const { year = 0, month = 1, day = 1, hour = 0, minute = 0, second = 0 } = parts;
  return Date.UTC(year, month - 1, day, hour, minute, second) + (((instant % 1000) + 1000) % 1000);
}

/** The local date at `instant` in the zone, `YYYY-MM-DD`. */
export function localDay(instant: Date, timeZone: string): string {
  return new Date(wallClockMs(instant.getTime(), timeZone)).toISOString().slice(0, 10);
}

/** The time on the zone's clock at `instant`, `HH:MM`. */
export function localTime(instant: Date, timeZone: string): string {
  return new Date(wallClockMs(instant.getTime(), timeZone)).toISOString().slice(11, 16);
}

/** The date `days` after `day`, both `YYYY-MM-DD`. */
export function addDays(day: string, days: number): string {
  return new Date(dayStartUtc(day) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * The instant the zone's clock shows `hour`:`minute` on `day`. When it shows it twice, as the
 * clocks go back, the first; when it skips it, as the clocks go forward, the first instant after
 * the gap, which is the first one at or after that wall time.
 */
export function zonedTime(day: string, hour: number, timeZone: string, minute = 0): Date {
  const wanted = dayStartUtc(day) + hour * HOUR_MS + minute * MINUTE_MS;
  // The offsets a day either side: a zone changes its offset at most once in between.
  const candidates = [-DAY_MS, 0, DAY_MS]
    .map((shift) => wanted - offsetAt(wanted + shift, timeZone))
    .toSorted((a, b) => a - b);
  for (const candidate of candidates) {
    if (wallClockMs(candidate, timeZone) === wanted) return new Date(candidate);
  }
  // A gap: the earliest candidate shows a time before it, the latest one after it. Search for the
  // transition, the first instant that shows a time at or after it.
  let before = candidates[0] ?? wanted;
  let after = candidates.at(-1) ?? wanted;
  while (after - before > 1) {
    const middle = Math.floor((before + after) / 2);
    if (wallClockMs(middle, timeZone) >= wanted) after = middle;
    else before = middle;
  }
  return new Date(after);
}

function offsetAt(instant: number, timeZone: string): number {
  return wallClockMs(instant, timeZone) - instant;
}

function dayStartUtc(day: string): number {
  const match = DAY_PATTERN.exec(day);
  if (match === null) throw new RangeError(`${day} is not a YYYY-MM-DD date`);
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}
