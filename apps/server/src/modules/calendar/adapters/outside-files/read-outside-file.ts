import type { OutsideFileFailure, OutsideTexts } from "../../ports/outside-file-reader.ts";
import { occurrencesOf, type OccurrenceTimes, type TimeSpan } from "./event-occurrences.ts";
import { calendarsIn, type IcalComponent } from "./ical-components.ts";
import {
  dayKeyOf,
  keyOf,
  outsideEventOf,
  type OccurrenceKey,
  type OutsideEvent,
  type TextLimits,
} from "./outside-event.ts";
import { ianaZone, zonesOf } from "./outside-zones.ts";

// Runs in the reader's worker (outside-file-worker.ts), so nothing here or below may import a
// workspace package: Node runs these files as they are, from src too.

/** What to read, as plain data that crosses to the worker; times are in milliseconds. */
export interface OutsideFileJob {
  readonly familyTimeZone: string;
  readonly span: TimeSpan;
  readonly limits: {
    readonly events: number;
    readonly occurrences: number;
    readonly texts: TextLimits;
  };
}

/** What the worker sends back: each event's texts once, its occurrences pointing at them. */
export type ReadOutsideFile =
  | {
      readonly kind: "read";
      readonly texts: readonly OutsideTexts[];
      readonly occurrences: readonly ReadOccurrence[];
      readonly skipped: number;
    }
  | { readonly kind: "failed"; readonly reason: OutsideFileFailure };

export interface ReadOccurrence extends OccurrenceTimes {
  /** Its texts, by their place in the list. */
  readonly texts: number;
  readonly allDay: boolean;
}

/** The events with one UID: a series or an event, and its occurrences changed apart. */
interface EventGroup {
  main: OutsideEvent | undefined;
  readonly changed: OutsideEvent[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** How far past the span a file's own zones are worked out: more than any occurrence lies past it. */
const ZONE_HORIZON_MS = 366 * DAY_MS;

/** Reads an iCal file's occurrences in the span; an event it can't read is left out and counted. */
export function readOutsideFile(file: Uint8Array, job: OutsideFileJob): ReadOutsideFile {
  const calendars = calendarsIn(file);
  if (calendars === undefined) return { kind: "failed", reason: "not-a-calendar" };
  const eventCount = calendars.flatMap(eventsIn).length;
  if (eventCount > job.limits.events) return { kind: "failed", reason: "too-many-events" };

  const events = calendars.flatMap((calendar) => readableEvents(calendar, job));
  let skipped = eventCount - events.length;
  const texts: OutsideTexts[] = [];
  const occurrences: ReadOccurrence[] = [];
  for (const { event, replaced } of shownEvents(events)) {
    const room = job.limits.occurrences - occurrences.length;
    const times = attempt(() => atMost(room + 1, occurrencesOf(event, job.span, replaced)));
    if (times === undefined) {
      skipped += 1;
      continue;
    }
    if (times.length > room) return { kind: "failed", reason: "too-many-occurrences" };
    if (times.length === 0) continue;
    const textsIndex = texts.push(event.texts) - 1;
    for (const time of times) {
      occurrences.push({ ...time, texts: textsIndex, allDay: event.allDay });
    }
  }
  return { kind: "read", texts, occurrences, skipped };
}

function eventsIn(calendar: IcalComponent): IcalComponent[] {
  return calendar.children.filter((component) => component.name === "VEVENT");
}

function readableEvents(calendar: IcalComponent, job: OutsideFileJob): OutsideEvent[] {
  const zones = {
    family: ianaZone(job.familyTimeZone),
    find: zonesOf(calendar, job.span.to + ZONE_HORIZON_MS),
  };
  return eventsIn(calendar)
    .map((component) => attempt(() => outsideEventOf(component, zones, job.limits.texts)))
    .filter((event) => event !== undefined);
}

/** A stranger's file may be wrong in any way, and one bad event must not cost the others. */
function attempt<Result>(read: () => Result): Result | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}

function atMost<Item>(limit: number, items: Iterable<Item>): Item[] {
  const taken: Item[] = [];
  for (const item of items) {
    taken.push(item);
    if (taken.length === limit) break;
  }
  return taken;
}

/** The events to show, each with the occurrences that changed ones stand in for. */
function* shownEvents(
  events: readonly OutsideEvent[],
): Generator<{ event: OutsideEvent; replaced: ReadonlySet<OccurrenceKey> }> {
  for (const { main, changed } of groupsByUid(events)) {
    if (main?.cancelled === true) continue;
    const latest = new Map<OccurrenceKey, OutsideEvent>();
    for (const event of changed) {
      const key = originalKeyOf(event, main ?? event);
      latest.set(key, newerOf(latest.get(key), event));
    }
    const replaced = new Set(latest.keys());
    if (main !== undefined) yield { event: main, replaced };
    for (const [key, event] of latest) {
      const isDeleted = main !== undefined && isExcluded(main, key);
      if (!event.cancelled && !isDeleted) yield { event, replaced: new Set() };
    }
  }
}

function groupsByUid(events: readonly OutsideEvent[]): EventGroup[] {
  const groups = new Map<unknown, EventGroup>();
  for (const event of events) {
    // An event without a UID is a group of its own.
    const key = event.uid ?? event;
    const group = groups.get(key) ?? { main: undefined, changed: [] };
    groups.set(key, group);
    if (event.originalStart === undefined) group.main = newerOf(group.main, event);
    else group.changed.push(event);
  }
  return [...groups.values()];
}

/** Of two versions of one event, the one with the higher SEQUENCE, or else the later in the file. */
function newerOf(earlier: OutsideEvent | undefined, later: OutsideEvent): OutsideEvent {
  return earlier !== undefined && earlier.sequence > later.sequence ? earlier : later;
}

function originalKeyOf(changed: OutsideEvent, series: OutsideEvent): OccurrenceKey {
  if (changed.originalStart === undefined) throw new Error("Not a changed occurrence");
  return keyOf(changed.originalStart, series);
}

/** Whether the series' EXDATEs take the occurrence away, by its moment or its whole day. */
function isExcluded(series: OutsideEvent, key: OccurrenceKey): boolean {
  if (series.excluded.has(key)) return true;
  return typeof key === "number" && series.excluded.has(dayKeyOf(series.zone.wallClockAt(key)));
}
