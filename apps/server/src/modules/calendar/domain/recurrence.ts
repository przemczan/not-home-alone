import { RRuleTemporal } from "rrule-temporal";
import { Temporal } from "temporal-polyfill";
import type { CalendarEvent, EventFields, EventSeries, Repeat } from "./event.ts";
import {
  addDays,
  addDuration,
  dateOf,
  durationOf,
  instantOf,
  isLocalDate,
  wallClockOf,
  wallClockText,
  type WallClockDuration,
} from "./event-time.ts";

// docs/calendar/decisions/0007-recurrence-library.md. A series' schedule is worked out on its
// wall clock, RFC 5545's rule over local times, by rrule-temporal on a zone without offsets; each
// occurrence's local start then becomes a moment in the event's own zone by itself. So a weekly
// 17:00 stays 17:00 across daylight-saving changes, and a start a clock-forward gap skips moves
// on that day alone, never on the days after it.

/** The zone the wall clock is worked out in: one without offsets, so local times stay as they are. */
const WALL_CLOCK = "UTC";
const RFC_WEEKDAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const;
const FREQUENCIES = { day: "DAILY", week: "WEEKLY", month: "MONTHLY", year: "YEARLY" } as const;
const DAY_MS = 24 * 60 * 60 * 1000;
/** How far to look for an occurrence, step by step: a month, a year, ten, a hundred. */
const OCCURRENCE_HORIZONS_DAYS = [31, 366, 3660, 36_600] as const;

/** One occurrence of an event, as a screen, the feed or a reminder takes it. */
export interface Occurrence extends EventFields {
  readonly eventId: string;
  /** Its original start on the series' wall clock; null for an event that doesn't repeat. */
  readonly key: string | null;
  /** The moments it starts and ends; an all-day one's are its days' bounds in the range's zone. */
  readonly start: Date;
  readonly end: Date;
  readonly ownerId: string;
  readonly private: boolean;
  readonly repeats: boolean;
  /** Whether it was changed apart from its series. */
  readonly changed: boolean;
  /** Its series' year of birth, for a Birthday's "Turns N"; null for none. */
  readonly birthYear: number | null;
}

/** The moments occurrences are looked for in; all-day ones are placed on `timeZone`'s days, UTC's by default. */
export interface OccurrenceRange {
  readonly from: Date;
  readonly to: Date;
  readonly timeZone?: string;
}

/**
 * The RRULE value of a repeat starting at the event's start, without DTSTART, as RFC 5545 §3.3.10
 * writes it. A day of the month past a month's end falls on its last day, 29 February on 28
 * February in other years, by BYSETPOS=-1, as tasks do.
 */
export function toRRule(
  repeat: Repeat,
  start: Pick<EventFields, "startLocal" | "timeZone" | "allDay">,
): string {
  const parts = scheduleParts(repeat, start.startLocal);
  if (repeat.ends.kind === "on") parts.push(`UNTIL=${untilOf(repeat.ends.date, start)}`);
  return parts.join(";");
}

/**
 * The occurrences of a series that overlap the range, by start, at most `limit`: its schedule
 * without the occurrences deleted alone, each changed occurrence in place of its own.
 */
export function expandOccurrences(
  series: EventSeries,
  range: OccurrenceRange,
  limit = 1000,
): Occurrence[] {
  const { event } = series;
  const zone = range.timeZone ?? WALL_CLOCK;
  if (event.repeat === null) {
    const single = occurrenceOf(event, event, null, zone, false);
    return overlaps(single, range) ? [single] : [];
  }
  const excluded = new Set(series.exclusions);
  const changed = new Map(series.changedOccurrences.map((one) => [one.originalStart, one]));
  const fromSchedule = scheduleKeysNear(event, range)
    .filter((key) => !excluded.has(key) && !changed.has(key))
    .map((key) => occurrenceAtKey(event, key, zone));
  const fromChanges = series.changedOccurrences
    .filter((one) => !excluded.has(one.originalStart))
    .map((one) => occurrenceOf(event, one, one.originalStart, zone, true));
  return [...fromSchedule, ...fromChanges]
    .filter((occurrence) => overlaps(occurrence, range))
    .toSorted(byStart)
    .slice(0, limit);
}

/** The first occurrence that starts after the moment, or undefined when the series has ended. */
export function nextOccurrence(
  series: EventSeries,
  after: Date,
  timeZone: string = WALL_CLOCK,
): Occurrence | undefined {
  for (const days of OCCURRENCE_HORIZONS_DAYS) {
    const range = { from: after, to: new Date(after.getTime() + days * DAY_MS), timeZone };
    const next = expandOccurrences(series, range).find((occurrence) => occurrence.start > after);
    if (next !== undefined) return next;
  }
  return undefined;
}

/**
 * The occurrence to show an event at as it stands at `now`: the one going on, otherwise the next,
 * otherwise its last. Leaves out the occurrences with the keys given; undefined when none is left.
 */
export function currentOccurrence(
  series: EventSeries,
  now: Date,
  timeZone: string,
  leftOut: ReadonlySet<string>,
): Occurrence | undefined {
  const { event } = series;
  if (event.repeat === null) return occurrenceAt(series, null, timeZone);
  const isKept = ({ key }: Occurrence): boolean => key === null || !leftOut.has(key);
  for (const days of OCCURRENCE_HORIZONS_DAYS) {
    const range = { from: now, to: new Date(now.getTime() + days * DAY_MS), timeZone };
    const next = expandOccurrences(series, range).find(isKept);
    if (next !== undefined) return next;
  }
  // Over, so looked for back from the schedule's end; each step takes all of its range, as the
  // last one is wanted. A changed occurrence may have moved past that end.
  const lastKey = lastOccurrenceKey(event);
  if (lastKey === null) return undefined;
  const scheduleEnd = instantOf(lastKey, WALL_CLOCK).getTime();
  for (const days of OCCURRENCE_HORIZONS_DAYS) {
    const range = { from: new Date(scheduleEnd - days * DAY_MS), to: now, timeZone };
    const last = expandOccurrences(series, range, Number.POSITIVE_INFINITY).findLast(isKept);
    if (last !== undefined) return last;
  }
  return undefined;
}

/** Whether the occurrence is over at the moment; one with no length only after its start. */
export function isOver({ start, end }: Pick<Occurrence, "start" | "end">, at: Date): boolean {
  return end <= at && start < at;
}

/**
 * The occurrence with the key: a changed one as it was changed, one on the schedule as the series
 * has it; undefined for a key off the schedule or deleted alone. An event that doesn't repeat has
 * one occurrence, keyed null.
 */
export function occurrenceAt(
  series: EventSeries,
  key: string | null,
  timeZone: string = WALL_CLOCK,
): Occurrence | undefined {
  const { event } = series;
  if (event.repeat === null) {
    return key === null ? occurrenceOf(event, event, null, timeZone, false) : undefined;
  }
  if (key === null || series.exclusions.includes(key)) return undefined;
  const changed = series.changedOccurrences.find((one) => one.originalStart === key);
  if (changed !== undefined) return occurrenceOf(event, changed, key, timeZone, true);
  return isOnSchedule(event, key) ? occurrenceAtKey(event, key, timeZone) : undefined;
}

/** Whether the key is one of the series' occurrences, deleted ones included. */
export function isOnSchedule(event: CalendarEvent, key: string): boolean {
  if (event.repeat === null || isLocalDate(key) !== event.allDay) return false;
  const at = onWallClock(key);
  return (
    endsAllow(event.repeat, key) && ruleOf(event, event.repeat).between(at, at, true).length > 0
  );
}

/**
 * How many occurrences the schedule has before the key, deleted ones included, as RFC 5545's
 * COUNT counts them; splitting an "after N times" series needs it.
 */
export function occurrencesBefore(event: CalendarEvent, key: string): number {
  if (event.repeat === null) return 0;
  const before = onWallClock(key);
  return ruleOf(event, event.repeat)
    .between(onWallClock(event.startLocal), before, true)
    .filter((date) => Temporal.ZonedDateTime.compare(date, before) < 0).length;
}

/** The local start of the series' last occurrence, or null for one that never ends. */
export function lastOccurrenceKey(event: CalendarEvent): string | null {
  const { repeat } = event;
  if (repeat === null) return event.startLocal;
  if (repeat.ends.kind === "never") return null;
  const rule = ruleOf(event, repeat);
  const last =
    repeat.ends.kind === "after"
      ? rule.all().at(-1)
      : rule.previous(onWallClock(`${addDays(repeat.ends.date, 1)}T00:00`), false);
  return last === undefined || last === null ? event.startLocal : keyOf(last, event.allDay);
}

/**
 * Whether the series has an occurrence left: false once each occurrence of one that ends was
 * deleted alone. A series that never ends always has one.
 */
export function hasOccurrencesLeft(series: EventSeries): boolean {
  const { event } = series;
  const last = lastOccurrenceKey(event);
  if (event.repeat === null || last === null) return true;
  const excluded = new Set(series.exclusions);
  return ruleOf(event, event.repeat)
    .between(onWallClock(event.startLocal), onWallClock(last), true)
    .some((date) => !excluded.has(keyOf(date, event.allDay)));
}

/** What storage keeps to find an event's rows by range, as moments; never the occurrences' truth. */
export interface StoredRange {
  readonly startsAt: Date;
  readonly endsAt: Date;
  /** When the series' last occurrence ends; null for one that never ends or doesn't repeat. */
  readonly repeatEndsAt: Date | null;
}

/** Any zone is at most 14 hours from UTC, so an all-day row is widened by that both ways. */
const ALL_DAY_WIDENING_MS = 14 * 60 * 60 * 1000;

/**
 * The moments storage keeps for a series or a changed occurrence, to pre-filter rows by range:
 * all-day ones placed on UTC's days and widened by 14 hours each way, as any zone's day lies there.
 */
export function storedRangeOf(
  fields: EventFields & { readonly repeat?: Repeat | null },
): StoredRange {
  const startsAt = startMoment(fields, fields.startLocal);
  const endsAt = endMoment(fields, fields.endLocal);
  const repeat = fields.repeat ?? null;
  if (repeat === null) return { startsAt, endsAt, repeatEndsAt: null };
  const lastKey = lastOccurrenceKey({ ...placeholderEvent, ...fields, repeat });
  return {
    startsAt,
    endsAt,
    repeatEndsAt:
      lastKey === null ? null : endMoment(fields, addDuration(lastKey, durationOf(fields))),
  };
}

const placeholderEvent = {
  id: "",
  familyId: "",
  ownerId: "",
  private: false,
  birthYear: null,
  createdAt: new Date(0),
  updatedAt: new Date(0),
};

function startMoment(fields: EventFields, local: string): Date {
  if (fields.timeZone !== null && !fields.allDay) return instantOf(local, fields.timeZone);
  return new Date(instantOf(local, WALL_CLOCK).getTime() - ALL_DAY_WIDENING_MS);
}

function endMoment(fields: EventFields, local: string): Date {
  if (fields.timeZone !== null && !fields.allDay) return instantOf(local, fields.timeZone);
  return new Date(instantOf(addDays(local, 1), WALL_CLOCK).getTime() + ALL_DAY_WIDENING_MS);
}

/** The rule parts that make the schedule, without its end by date. */
function scheduleParts(repeat: Repeat, startLocal: string): string[] {
  const parts = [`FREQ=${FREQUENCIES[repeat.unit]}`];
  if (repeat.interval !== 1) parts.push(`INTERVAL=${String(repeat.interval)}`);
  const start = wallClockOf(startLocal);
  if (repeat.unit === "week") {
    const weekdays = repeat.weekdays.toSorted((one, other) => one - other);
    parts.push(`BYDAY=${weekdays.map((day) => RFC_WEEKDAYS[day - 1]).join(",")}`, "WKST=MO");
  }
  if (repeat.unit === "month") parts.push(...dayOfMonthParts(repeat.dayOfMonth));
  if (repeat.unit === "year") {
    parts.push(`BYMONTH=${String(start.month)}`, ...dayOfMonthParts(start.day));
  }
  if (repeat.ends.kind === "after") parts.push(`COUNT=${String(repeat.ends.times)}`);
  return parts;
}

/** A day past the 28th falls on the month's last day in shorter months. */
function dayOfMonthParts(day: number): string[] {
  if (day <= 28) return [`BYMONTHDAY=${String(day)}`];
  const days = Array.from({ length: day - 27 }, (_, index) => String(28 + index));
  return [`BYMONTHDAY=${days.join(",")}`, "BYSETPOS=-1"];
}

/**
 * UNTIL as RFC 5545 needs it: a day for an all-day event; for a timed one, in UTC, the last
 * minute of the end day in the event's zone.
 */
function untilOf(date: string, start: Pick<EventFields, "timeZone" | "allDay">): string {
  if (start.allDay || start.timeZone === null) return date.replaceAll("-", "");
  const lastMinute = Temporal.Instant.fromEpochMilliseconds(
    instantOf(`${date}T23:59`, start.timeZone).getTime(),
  );
  return lastMinute.toString({ smallestUnit: "second" }).replaceAll("-", "").replaceAll(":", "");
}

function ruleOf(event: Pick<EventFields, "startLocal">, repeat: Repeat): RRuleTemporal {
  return new RRuleTemporal({
    rruleString: scheduleParts(repeat, event.startLocal).join(";"),
    dtstart: onWallClock(event.startLocal),
    temporal: Temporal,
  });
}

/** The schedule's keys whose occurrences may overlap the range; the caller checks each exactly. */
function scheduleKeysNear(event: CalendarEvent, range: OccurrenceRange): string[] {
  if (event.repeat === null) return [];
  const { repeat } = event;
  const lasts = durationMs(durationOf(event));
  // A zone is at most 14 hours from the wall clock; a day either way covers it and daylight saving.
  const from = new Date(range.from.getTime() - DAY_MS - lasts);
  const to = new Date(Math.min(range.to.getTime() + DAY_MS, endsByDateBound(repeat)));
  if (from > to) return [];
  return ruleOf(event, repeat)
    .between(from, to, true)
    .map((date) => keyOf(date, event.allDay))
    .filter((key) => endsAllow(repeat, key));
}

function durationMs(duration: WallClockDuration): number {
  return (duration.days + 1) * DAY_MS + duration.minutes * 60_000;
}

/**
 * The wall-clock moment after which an end by date has no occurrence, or no bound for any other
 * end. The rule itself carries no UNTIL, so a range far past the end would walk it for nothing.
 */
function endsByDateBound(repeat: Repeat): number {
  if (repeat.ends.kind !== "on") return Number.POSITIVE_INFINITY;
  return onWallClock(`${addDays(repeat.ends.date, 1)}T00:00`).epochMilliseconds;
}

/** An end by date lets no occurrence start after its day. */
function endsAllow(repeat: Repeat, key: string): boolean {
  return repeat.ends.kind !== "on" || dateOf(key) <= repeat.ends.date;
}

function occurrenceAtKey(event: CalendarEvent, key: string, zone: string): Occurrence {
  return occurrenceOf(
    event,
    { ...event, startLocal: key, endLocal: addDuration(key, durationOf(event)) },
    key,
    zone,
    false,
  );
}

function occurrenceOf(
  event: CalendarEvent,
  fields: EventFields,
  key: string | null,
  allDayZone: string,
  changed: boolean,
): Occurrence {
  const zone = fields.allDay ? allDayZone : (fields.timeZone ?? allDayZone);
  return {
    title: fields.title,
    description: fields.description,
    place: fields.place,
    placeLink: fields.placeLink,
    category: fields.category,
    allDay: fields.allDay,
    startLocal: fields.startLocal,
    endLocal: fields.endLocal,
    timeZone: fields.allDay ? null : fields.timeZone,
    participantIds: fields.participantIds,
    eventId: event.id,
    key,
    start: instantOf(fields.startLocal, zone),
    end: fields.allDay
      ? instantOf(addDays(fields.endLocal, 1), zone)
      : instantOf(fields.endLocal, zone),
    ownerId: event.ownerId,
    private: event.private,
    repeats: event.repeat !== null,
    changed,
    birthYear: event.birthYear,
  };
}

/** A zero-length occurrence overlaps when it starts in the range. */
function overlaps(occurrence: Occurrence, range: OccurrenceRange): boolean {
  if (occurrence.start >= range.to) return false;
  if (occurrence.end > range.from) return true;
  return occurrence.start.getTime() === occurrence.end.getTime() && occurrence.start >= range.from;
}

function byStart(one: Occurrence, other: Occurrence): number {
  return (
    one.start.getTime() - other.start.getTime() ||
    Number(other.allDay) - Number(one.allDay) ||
    one.title.localeCompare(other.title)
  );
}

function onWallClock(local: string): Temporal.ZonedDateTime {
  return wallClockOf(local).toZonedDateTime(WALL_CLOCK);
}

function keyOf(date: Temporal.ZonedDateTime, allDay: boolean): string {
  const local = date.toPlainDateTime();
  return allDay ? local.toPlainDate().toString() : wallClockText(local);
}
