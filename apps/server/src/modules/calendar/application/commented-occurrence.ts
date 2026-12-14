import type { EventSeries } from "../domain/event.ts";
import { nextOccurrence, type Occurrence } from "../domain/recurrence.ts";
import { occurrenceToShow } from "./shown-event.ts";

/**
 * The changed occurrence whose comments the occurrence with the key shows, by its key; null for
 * the event's or series', which every occurrence not changed apart shows. Its first occurrence when
 * the key is left out, as the event's screen opens it (docs/calendar/spec.md, Comments). Throws
 * `OccurrenceNotFound` for a key off the schedule or deleted.
 */
export function commentedOccurrence(series: EventSeries, key: string | undefined): string | null {
  const occurrence = occurrenceToShow(series, key);
  return occurrence.changed ? occurrence.key : null;
}

/** How many occurrences on a mention's link looks past for one not changed apart. */
const PLAIN_OCCURRENCE_TRIES = 50;

/**
 * The screen a comment's mention opens: a changed occurrence's own, or the series' next occurrence
 * not changed apart, which shows the series' comments; the event's screen alone for an event that
 * doesn't repeat, or a series with no such occurrence ahead.
 */
export function commentLink(series: EventSeries, occurrence: string | null, now: Date): string {
  const path = `/calendar/events/${encodeURIComponent(series.event.id)}`;
  const key = occurrence ?? nextPlainOccurrence(series, now)?.key ?? null;
  return key === null ? path : `${path}?at=${encodeURIComponent(key)}`;
}

function nextPlainOccurrence(series: EventSeries, now: Date): Occurrence | undefined {
  if (series.event.repeat === null) return undefined;
  let after = now;
  for (let tries = 0; tries < PLAIN_OCCURRENCE_TRIES; tries += 1) {
    const next = nextOccurrence(series, after);
    if (next === undefined || !next.changed) return next;
    after = next.start;
  }
  return undefined;
}
