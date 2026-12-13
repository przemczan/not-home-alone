/** Minutes in a day; a time of day is a minute in `[0, MINUTES_PER_DAY)`. */
export const MINUTES_PER_DAY = 24 * 60;

/** The quiet hours a member who never set them is offered: 22:00 to 07:00. */
export const DEFAULT_QUIET_HOURS = { startMinute: 22 * 60, endMinute: 7 * 60 } as const;

const formats = new Map<string, Intl.DateTimeFormat>();

/** One formatter per zone, as building one is far slower than formatting with it. */
function formatIn(zone: string): Intl.DateTimeFormat {
  let format = formats.get(zone);
  if (format === undefined) {
    format = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formats.set(zone, format);
  }
  return format;
}

/** The wall-clock minute after midnight `at` shows in the zone. */
export function localMinuteOf(at: Date, zone: string): number {
  let hour = 0;
  let minute = 0;
  for (const part of formatIn(zone).formatToParts(at)) {
    if (part.type === "hour") hour = Number(part.value);
    else if (part.type === "minute") minute = Number(part.value);
  }
  return hour * 60 + minute;
}

/**
 * Whether `at` falls in quiet hours from `start` up to, not including, `end`, both minutes after
 * midnight on the wall clock of `zone`; when `end` is before `start` the range crosses midnight.
 * Comparing wall-clock times needs no offset arithmetic, so daylight-saving nights hold too: quiet
 * hours run from the clock showing `start` to it showing `end`, and an hour the clock repeats is
 * quiet both times when the range covers it.
 */
export function isWithinQuietHours(at: Date, zone: string, start: number, end: number): boolean {
  const minute = localMinuteOf(at, zone);
  return start < end ? start <= minute && minute < end : minute >= start || minute < end;
}

/** A minute after midnight as `HH:MM`. */
export function formatTimeOfDay(minute: number): string {
  const hours = Math.floor(minute / 60);
  return `${String(hours).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

/** `HH:MM`, as the contracts check it, as minutes after midnight. */
export function parseTimeOfDay(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}
