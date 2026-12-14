const MINUTE = 60_000;
const HALF_DAY = 12 * 60 * MINUTE;

const formats = new Map<string, Intl.DateTimeFormat>();

/** One formatter per zone, as building one is far slower than formatting with it. */
function formatIn(zone: string): Intl.DateTimeFormat {
  let format = formats.get(zone);
  if (format === undefined) {
    format = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formats.set(zone, format);
  }
  return format;
}

/** How far ahead of UTC the wall clock of `zone` is at `instant`, in milliseconds. */
function offsetAt(zone: string, instant: number): number {
  const parts: Record<string, number> = {};
  for (const part of formatIn(zone).formatToParts(instant)) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  const wall = Date.UTC(
    parts["year"] ?? 0,
    (parts["month"] ?? 1) - 1,
    parts["day"] ?? 1,
    parts["hour"] ?? 0,
    parts["minute"] ?? 0,
    parts["second"] ?? 0,
  );
  return wall - Math.floor(instant / 1000) * 1000;
}

/**
 * The instant the wall clock of the IANA `zone` shows `dayMinute` on `date` (`YYYY-MM-DD`)
 * (docs/tasks/decisions/0012-reminders-as-built.md). A time a daylight-saving change skips moves
 * forward by the gap, as the clock would have shown it without the change (02:30 becomes 03:30); a
 * time the clock shows twice takes the earlier moment.
 */
export function zonedTime(date: string, dayMinute: number, zone: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    throw new Error(`${date} isn't a YYYY-MM-DD date`);
  }
  const wall = Date.UTC(year, month - 1, day) + dayMinute * MINUTE;
  // A day holds at most one change of offset, so the offsets half a day either side are the only
  // ones the wall time can be read with.
  const offsetBefore = offsetAt(zone, wall - HALF_DAY);
  const offsetAfter = offsetAt(zone, wall + HALF_DAY);
  const matches = [offsetBefore, offsetAfter]
    .map((offset) => wall - offset)
    .filter((instant) => offsetAt(zone, instant) === wall - instant);
  if (matches.length === 0) return new Date(wall - offsetBefore);
  return new Date(Math.min(...matches));
}

/** The minutes since midnight of an `HH:MM` time. */
export function minuteOfDay(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  if (hours === undefined || minutes === undefined) throw new Error(`${time} isn't an HH:MM time`);
  return hours * 60 + minutes;
}
