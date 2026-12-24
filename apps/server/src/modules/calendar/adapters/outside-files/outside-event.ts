import type { Temporal } from "temporal-polyfill";
import type { OutsideTexts } from "../../ports/outside-file-reader.ts";
import { propertiesOf, propertyOf, textOf, type IcalComponent } from "./ical-components.ts";
import {
  addedTimesOf,
  lengthOf,
  NO_WALL_CLOCK_LENGTH,
  timeOf,
  timesOf,
  type IcalTime,
  type OccurrenceLength,
} from "./ical-times.ts";
import type { OutsideZone } from "./outside-zone.ts";
import { UTC_ZONE, type ZoneFinder } from "./outside-zones.ts";
import { recurrenceRuleOf, type RecurrenceRule } from "./recurrence-rule.ts";

export interface TextLimits {
  readonly title: number;
  readonly place: number;
  readonly description: number;
}

/** The zones an event's times are read in. */
export interface EventZones {
  readonly family: OutsideZone;
  readonly find: ZoneFinder;
}

/** What tells a series' occurrences apart: its start's moment, or its whole day. */
export type OccurrenceKey = number | string;

/** A time as the file gives it, with its moment unless it is a date or floating. */
export interface PlacedTime {
  readonly time: IcalTime;
  readonly moment: number | undefined;
}

export interface AddedStart {
  readonly start: PlacedTime;
  /** Only a period has its own. */
  readonly length: OccurrenceLength | undefined;
}

/** A VEVENT: an event, a series, or one occurrence of a series changed apart from it. */
export interface OutsideEvent {
  /** Undefined when the file gives none, so nothing else in it can refer to the event. */
  readonly uid: string | undefined;
  readonly sequence: number;
  readonly cancelled: boolean;
  readonly texts: OutsideTexts;
  readonly allDay: boolean;
  /** Its own zone; an all-day event's days are UTC's. */
  readonly zone: OutsideZone;
  readonly start: Temporal.PlainDateTime;
  readonly length: OccurrenceLength;
  readonly rule: RecurrenceRule | undefined;
  readonly added: readonly AddedStart[];
  readonly excluded: ReadonlySet<OccurrenceKey>;
  /** The start its series gave a changed occurrence; undefined for any other event. */
  readonly originalStart: PlacedTime | undefined;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Reads a VEVENT; throws when a part that decides its times or texts can't be followed. */
export function outsideEventOf(
  component: IcalComponent,
  zones: EventZones,
  limits: TextLimits,
): OutsideEvent {
  if (!component.complete) throw new RangeError("The event has no end");
  const place = (time: IcalTime): PlacedTime => ({ time, moment: momentOf(time, zones.find) });
  const { allDay, zone, start } = startOf(component, zones);
  const [ruleProperty, ...otherRules] = propertiesOf(component, "RRULE");
  const added = propertiesOf(component, "RDATE")
    .flatMap(addedTimesOf)
    .map((time) => addedStartOf(time, { allDay, zone }, place));
  const recurrenceId = propertyOf(component, "RECURRENCE-ID");
  const repeats = ruleProperty !== undefined || added.length > 0;
  if (otherRules.length > 0 || component.lines.has("EXRULE")) {
    throw new RangeError("The calendar follows one rule only");
  }
  if (recurrenceId !== undefined && (repeats || "range" in recurrenceId.parameters)) {
    throw new RangeError("A changed occurrence is one alone");
  }
  const excluded = propertiesOf(component, "EXDATE")
    .flatMap(timesOf)
    .map((time) => keyOf(place(time), { allDay, zone }));
  return {
    uid: textOf(component, "UID") || undefined,
    sequence: Number(propertyOf(component, "SEQUENCE")?.value ?? 0),
    cancelled: textOf(component, "STATUS").toUpperCase() === "CANCELLED",
    texts: {
      title: cutText(textOf(component, "SUMMARY"), limits.title),
      place: cutText(textOf(component, "LOCATION"), limits.place),
      description: cutText(textOf(component, "DESCRIPTION"), limits.description),
    },
    allDay,
    zone,
    start,
    length: eventLengthOf(component, { allDay, zone, start, repeats }, place),
    rule: ruleProperty === undefined ? undefined : recurrenceRuleOf(ruleProperty),
    added,
    excluded: new Set(excluded),
    originalStart: recurrenceId === undefined ? undefined : place(timeOf(recurrenceId)),
  };
}

/**
 * The key of the occurrence a time means in a series. A date means the whole day in a series with
 * times too, as many files write EXDATE; a floating time is on the series' own clock.
 */
export function keyOf(
  { time, moment }: PlacedTime,
  series: Pick<OutsideEvent, "allDay" | "zone">,
): OccurrenceKey {
  if (series.allDay) return UTC_ZONE.momentOf(time.wallClock.withPlainTime());
  if (time.form === "date") return dayKeyOf(time.wallClock);
  return moment ?? series.zone.momentOf(time.wallClock);
}

/** The key of all occurrences that start on the wall clock's day. */
export function dayKeyOf(wallClock: Temporal.PlainDateTime): OccurrenceKey {
  return wallClock.toPlainDate().toString();
}

function momentOf(time: IcalTime, find: ZoneFinder): number | undefined {
  if (time.form === "utc") return UTC_ZONE.momentOf(time.wallClock);
  if (time.timeZoneId === undefined) return undefined;
  return find(time.timeZoneId).momentOf(time.wallClock);
}

function startOf(
  component: IcalComponent,
  zones: EventZones,
): Pick<OutsideEvent, "allDay" | "zone" | "start"> {
  const property = propertyOf(component, "DTSTART");
  if (property === undefined) throw new RangeError("The event has no start");
  const { form, wallClock: start, timeZoneId } = timeOf(property);
  if (form === "date") return { allDay: true, zone: UTC_ZONE, start };
  if (form === "utc") return { allDay: false, zone: UTC_ZONE, start };
  const zone = timeZoneId === undefined ? zones.family : zones.find(timeZoneId);
  return { allDay: false, zone, start };
}

function addedStartOf(
  { start, length, end }: ReturnType<typeof addedTimesOf>[number],
  series: Pick<OutsideEvent, "allDay" | "zone">,
  place: (time: IcalTime) => PlacedTime,
): AddedStart {
  const placed = place(start);
  const isPeriod = end !== undefined || length !== undefined;
  if (isPeriod && series.allDay) throw new RangeError("An all-day event has no periods");
  if (end === undefined) return { start: placed, length };
  const lasts = momentIn(series.zone, place(end)) - momentIn(series.zone, placed);
  return { start: placed, length: exactLength(lasts) };
}

function eventLengthOf(
  component: IcalComponent,
  event: Pick<OutsideEvent, "allDay" | "zone" | "start"> & { readonly repeats: boolean },
  place: (time: IcalTime) => PlacedTime,
): OccurrenceLength {
  const { allDay, zone } = event;
  const endProperty = propertyOf(component, "DTEND");
  const durationProperty = propertyOf(component, "DURATION");
  if (endProperty === undefined) {
    const length = durationProperty === undefined ? exactLength(0) : lengthOf(durationProperty);
    return allDay ? wholeDays(length) : length;
  }
  const end = place(timeOf(endProperty));
  if ((end.time.form === "date") !== allDay) {
    throw new RangeError("The event's end isn't of its start's kind");
  }
  const startsAt = zone.momentOf(event.start);
  const endsAt = momentIn(zone, end);
  const exact = exactLength(endsAt - startsAt);
  if (allDay) return wholeDays(exact);
  if (!event.repeats) return exact;
  // Each occurrence lasts as long on the clock as the first, as in domain/recurrence.ts.
  const wallClock = zone
    .wallClockAt(startsAt)
    .until(zone.wallClockAt(endsAt), { largestUnit: "day" });
  return wallClock.sign < 0 ? exact : { wallClock, exactMs: 0 };
}

function momentIn(zone: OutsideZone, { time, moment }: PlacedTime): number {
  return moment ?? zone.momentOf(time.wallClock);
}

function exactLength(exactMs: number): OccurrenceLength {
  if (exactMs < 0) throw new RangeError("The event ends before it starts");
  return { wallClock: NO_WALL_CLOCK_LENGTH, exactMs };
}

/** An all-day event lasts a day at least, also when its file ends it on the day it starts. */
function wholeDays({ wallClock, exactMs }: OccurrenceLength): OccurrenceLength {
  const lasts = wallClock.total("milliseconds") + exactMs;
  if (lasts % DAY_MS !== 0) throw new RangeError("An all-day event lasts whole days");
  return exactLength(Math.max(lasts, DAY_MS));
}

/** The text with plain line ends, cut to the limit but never inside a character's surrogate pair. */
function cutText(text: string, limit: number): string {
  const plain = text.replaceAll(/\r\n?/g, "\n");
  if (plain.length <= limit) return plain;
  const isPairCut = /[\uD800-\uDBFF]/.test(plain.charAt(limit - 1));
  return plain.slice(0, isPairCut ? limit - 1 : limit).trimEnd();
}
