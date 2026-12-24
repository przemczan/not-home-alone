import { Temporal } from "temporal-polyfill";
import { propertiesOf, propertyOf, type IcalComponent } from "./ical-components.ts";
import { addedTimesOf, timeOf, utcOffsetOf } from "./ical-times.ts";
import type { OutsideZone } from "./outside-zone.ts";
import { recurrenceRuleOf, startsOf } from "./recurrence-rule.ts";

/** A moment the zone's offset from UTC changes, in milliseconds. */
interface OffsetChange {
  readonly at: number;
  readonly offsetBefore: number;
  readonly offsetAfter: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The zone a VTIMEZONE defines. Its changes are worked out once, from its first to `horizon`; after
 * that the last offset stays. Throws for a definition that can't be read or has no offsets.
 */
export function fileTimeZone(definition: IcalComponent, horizon: number): OutsideZone {
  if (!definition.complete) throw new RangeError("The zone's definition has no end");
  const changes = definition.children
    .filter(({ name }) => name === "STANDARD" || name === "DAYLIGHT")
    .flatMap((observance) => changesOf(observance, horizon))
    .toSorted((one, other) => one.at - other.at);
  const [first] = changes;
  if (first === undefined) throw new RangeError("The zone has no offsets");

  const offsetAt = (moment: number): number =>
    lastChangeBy(changes, moment)?.offsetAfter ?? first.offsetBefore;
  return {
    momentOf: (wallClock) => {
      const local = asIfUtc(wallClock);
      const before = offsetAt(local - DAY_MS);
      const after = offsetAt(local + DAY_MS);
      const moments = [local - before, local - after].filter(
        (moment) => moment + offsetAt(moment) === local,
      );
      // In a gap no moment shows this time: the offset before it moves the time on by the gap.
      return moments.length > 0 ? Math.min(...moments) : local - before;
    },
    wallClockAt: (moment) => wallClockOf(moment + offsetAt(moment)),
  };
}

/** Each time a STANDARD or DAYLIGHT part begins; its starts are on the clock it changes from. */
function changesOf(observance: IcalComponent, horizon: number): OffsetChange[] {
  const offsetBefore = offsetOf(observance, "TZOFFSETFROM");
  const offsetAfter = offsetOf(observance, "TZOFFSETTO");
  const start = propertyOf(observance, "DTSTART");
  if (start === undefined) throw new RangeError("The zone's offset has no start");
  const first = timeOf(start).wallClock;
  const repeated = {
    wallClock: first,
    isDate: false,
    wallClockAt: (moment: number) => wallClockOf(moment + offsetBefore),
  };
  const added = propertiesOf(observance, "RDATE")
    .flatMap(addedTimesOf)
    .map((time) => time.start.wallClock);
  const starts = [
    first,
    ...added,
    ...propertiesOf(observance, "RRULE").flatMap((rule) =>
      startsOf(recurrenceRuleOf(rule), repeated, asIfUtc(first), horizon),
    ),
  ];
  return starts.map((wallClock) => ({
    at: asIfUtc(wallClock) - offsetBefore,
    offsetBefore,
    offsetAfter,
  }));
}

function offsetOf(observance: IcalComponent, name: string): number {
  const property = propertyOf(observance, name);
  if (property === undefined) throw new RangeError(`The zone's offset has no ${name}`);
  return utcOffsetOf(property);
}

/** The last change at or before the moment, by halving the sorted list. */
function lastChangeBy(changes: readonly OffsetChange[], moment: number): OffsetChange | undefined {
  let low = 0;
  let high = changes.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if ((changes[middle]?.at ?? Number.POSITIVE_INFINITY) <= moment) low = middle + 1;
    else high = middle;
  }
  return changes[low - 1];
}

function asIfUtc(wallClock: Temporal.PlainDateTime): number {
  return wallClock.toZonedDateTime("UTC").epochMilliseconds;
}

function wallClockOf(asIfUtcMoment: number): Temporal.PlainDateTime {
  return Temporal.Instant.fromEpochMilliseconds(asIfUtcMoment)
    .toZonedDateTimeISO("UTC")
    .toPlainDateTime();
}
