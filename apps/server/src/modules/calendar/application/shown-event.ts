import { InvalidEvent, OccurrenceNotFound } from "../domain/errors.ts";
import type { CalendarEvent, EventSeries } from "../domain/event.ts";
import { instantOf } from "../domain/event-time.ts";
import { nextOccurrence, occurrenceAt, type Occurrence } from "../domain/recurrence.ts";
import type { Members, NamedMember } from "../ports/members.ts";

/** An event as a screen opens it: its series, one occurrence, and who takes part in it by name. */
export interface ShownEvent {
  /** The event, or the series the occurrence is of. */
  readonly event: CalendarEvent;
  readonly occurrence: Occurrence;
  /** The occurrence's participants, by display name, a removed member too. */
  readonly participants: readonly NamedMember[];
  /** When the occurrence was last changed: a changed occurrence's own time, otherwise its event's. */
  readonly updatedAt: Date;
}

/** The event at the occurrence, with its participants' names. */
export function shownAt(
  members: Pick<Members, "namesOf">,
  series: EventSeries,
  occurrence: Occurrence,
): ShownEvent {
  const { event } = series;
  const names = members.namesOf(event.familyId, occurrence.participantIds);
  const participants = occurrence.participantIds
    .map((memberId) => names.get(memberId) ?? { memberId, displayName: "", removed: true })
    .toSorted(
      (one, other) =>
        one.displayName.localeCompare(other.displayName) ||
        (one.memberId < other.memberId ? -1 : one.memberId > other.memberId ? 1 : 0),
    );
  const changed = series.changedOccurrences.find((one) => one.originalStart === occurrence.key);
  return {
    event,
    occurrence,
    participants,
    updatedAt: occurrence.changed && changed !== undefined ? changed.updatedAt : event.updatedAt,
  };
}

/**
 * The occurrence with the key, or the event's first when the key is left out; an event that
 * doesn't repeat has one, whatever the key. Throws `OccurrenceNotFound` for a key off the
 * schedule or deleted, and for a series with no occurrence left.
 */
export function occurrenceToShow(series: EventSeries, key: string | undefined): Occurrence {
  if (key === undefined || series.event.repeat === null) return firstOccurrence(series);
  const occurrence = occurrenceAt(series, key);
  if (occurrence === undefined) throw new OccurrenceNotFound();
  return occurrence;
}

/**
 * The series' first occurrence left, by start: its first on the schedule unless deleted alone, or
 * the first after it, a changed one moved earlier included.
 */
export function firstOccurrence(series: EventSeries): Occurrence {
  const { event } = series;
  const atStart = occurrenceAt(series, event.repeat === null ? null : event.startLocal);
  if (atStart !== undefined && !atStart.changed) return atStart;
  const firstStart = instantOf(
    event.startLocal,
    event.allDay || event.timeZone === null ? "UTC" : event.timeZone,
  );
  const next = event.repeat === null ? undefined : nextOccurrence(series, firstStart);
  const candidates = [
    atStart,
    next,
    ...series.changedOccurrences.map((one) => occurrenceAt(series, one.originalStart)),
  ].filter((one) => one !== undefined);
  const first = candidates.toSorted((one, other) => one.start.getTime() - other.start.getTime())[0];
  if (first === undefined) throw new OccurrenceNotFound();
  return first;
}

/**
 * The key of an occurrence a scope of `this` or `following` names, which must be one of the
 * series'. Throws `InvalidEvent` when it is left out, `OccurrenceNotFound` when it isn't one.
 */
export function requiredOccurrence(series: EventSeries, key: string | undefined): string {
  if (key === undefined) {
    throw new InvalidEvent(
      "This occurrence, or this and the following ones, needs the occurrence.",
    );
  }
  if (occurrenceAt(series, key) === undefined) throw new OccurrenceNotFound();
  return key;
}
