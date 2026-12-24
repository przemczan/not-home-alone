import type { Temporal } from "temporal-polyfill";
import type { OccurrenceLength } from "./ical-times.ts";
import { dayKeyOf, type OccurrenceKey, type OutsideEvent } from "./outside-event.ts";
import { startsOf } from "./recurrence-rule.ts";

/** The moments looked at, in milliseconds. */
export interface TimeSpan {
  readonly from: number;
  readonly to: number;
}

/** One occurrence, in milliseconds; an all-day one's bounds are its days' in UTC. */
export interface OccurrenceTimes {
  readonly startsAt: number;
  readonly endsAt: number;
}

interface Start {
  readonly wallClock: Temporal.PlainDateTime;
  readonly startsAt: number;
  readonly length: OccurrenceLength;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/**
 * A day inside the years written with four digits, 1 to 9999, so an occurrence's days and times can
 * be written as the calendar's own in any zone. Files end an endless event on 9999-12-31.
 */
const EARLIEST_SHOWN = Date.parse("0001-01-02T00:00:00Z");
const LATEST_SHOWN = Date.parse("9999-12-31T00:00:00Z");

/**
 * The event's occurrences that overlap the span, without its excluded ones and those `replaced` by
 * a changed occurrence. An endless rule gives only those near the span.
 */
export function* occurrencesOf(
  event: OutsideEvent,
  span: TimeSpan,
  replaced: ReadonlySet<OccurrenceKey> = new Set(),
): Generator<OccurrenceTimes> {
  const isLeftOut = (key: OccurrenceKey): boolean => event.excluded.has(key) || replaced.has(key);
  const given = new Set<number>();
  for (const { wallClock, startsAt, length } of startsNear(event, span)) {
    if (given.has(startsAt) || isLeftOut(startsAt) || isLeftOut(dayKeyOf(wallClock))) continue;
    given.add(startsAt);
    const occurrence = { startsAt, endsAt: endOf(event, wallClock, startsAt, length) };
    if (overlaps(occurrence, span)) yield withinShownYears(occurrence);
  }
}

/** The starts an RDATE adds, then the event's own and its rule's, on the event's wall clock. */
function* startsNear(event: OutsideEvent, span: TimeSpan): Generator<Start> {
  const { zone, allDay, length } = event;
  for (const { start, length: ownLength } of event.added) {
    const { form, wallClock: written } = start.time;
    // A date added to a series with times is the day of an occurrence at the series' own time.
    const isDay = form === "date" || allDay;
    const wallClock = isDay ? written.withPlainTime(event.start.toPlainTime()) : written;
    const startsAt = (allDay ? undefined : start.moment) ?? zone.momentOf(wallClock);
    yield { wallClock: zone.wallClockAt(startsAt), startsAt, length: ownLength ?? length };
  }
  for (const wallClock of ownStarts(event, span)) {
    yield { wallClock, startsAt: zone.momentOf(wallClock), length };
  }
}

function ownStarts(event: OutsideEvent, span: TimeSpan): Temporal.PlainDateTime[] {
  const { rule, start, zone, length } = event;
  if (rule === undefined) return [start];
  const lasts = length.wallClock.total("milliseconds") + length.exactMs;
  // Any zone is less than a day from the wall clock the rule is worked out on.
  return startsOf(
    rule,
    { wallClock: start, isDate: event.allDay, wallClockAt: (moment) => zone.wallClockAt(moment) },
    span.from - lasts - DAY_MS,
    span.to + DAY_MS,
  );
}

function endOf(
  event: OutsideEvent,
  wallClock: Temporal.PlainDateTime,
  startsAt: number,
  { wallClock: lasts, exactMs }: OccurrenceLength,
): number {
  if (lasts.blank) return startsAt + exactMs;
  // A start that a clock-forward gap moves on may pass its own end.
  return Math.max(startsAt, event.zone.momentOf(wallClock.add(lasts)) + exactMs);
}

function withinShownYears({ startsAt, endsAt }: OccurrenceTimes): OccurrenceTimes {
  return {
    startsAt: Math.max(startsAt, EARLIEST_SHOWN),
    endsAt: Math.min(endsAt, LATEST_SHOWN),
  };
}

/** One without a length overlaps when it starts in the span. */
function overlaps({ startsAt, endsAt }: OccurrenceTimes, { from, to }: TimeSpan): boolean {
  if (startsAt >= to) return false;
  return endsAt > from || (startsAt === endsAt && startsAt >= from);
}
