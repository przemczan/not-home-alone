import { isDeepStrictEqual } from "node:util";
import { InvalidEvent, OccurrenceNotFound, PlaceLinkNotAvailable } from "../domain/errors.ts";
import type {
  CalendarEvent,
  EventFields,
  EventSeries,
  EventTimes,
  Repeat,
} from "../domain/event.ts";
import { instantOf, localOf } from "../domain/event-time.ts";
import type { OccurrenceName } from "../domain/occurrence-id.ts";
import { occurrenceAt } from "../domain/recurrence.ts";
import type { EventRepository } from "../ports/event-repository.ts";
import type { PlaceLinks } from "../ports/place-links.ts";
import type { TimeZones } from "../ports/time-zones.ts";
import type { Actor } from "./actor.ts";
import type { ChangeEvent } from "./change-event.ts";
import type { FieldChanges } from "./field-changes.ts";
import { visibleEvent } from "./visible-event.ts";

/** What an assistant may change of an event; a field left out stays. */
export interface SafeChanges {
  readonly title?: string | undefined;
  readonly description?: string | undefined;
  /** Takes the place of a linked one too. */
  readonly place?: string | undefined;
  readonly participantIds?: readonly string[] | undefined;
  /** On the family's clock, whatever zone the event keeps. */
  readonly times?: EventTimes | undefined;
  readonly repeat?: Repeat | undefined;
}

export type EventState = EventFields & { readonly repeat: Repeat | null };

export interface SafelyChanged {
  readonly event: CalendarEvent;
  readonly before: EventState;
  readonly after: EventState;
}

/**
 * Changes an event, or one day of a repeating one, so that nothing is lost which the old values in
 * the answer couldn't put back (docs/integrations/decisions/0003-assistant-actions.md). Another
 * repeat, or other times for every day, would end days, bring deleted ones back and drop the days
 * changed apart with their comments; so a repeating event keeps both, and only its days are moved,
 * one at a time.
 */
export class ChangeEventSafely {
  readonly #changeEvent: ChangeEvent;
  readonly #events: Pick<EventRepository, "find">;
  readonly #timeZones: Pick<TimeZones, "family">;

  constructor(dependencies: {
    readonly changeEvent: ChangeEvent;
    readonly events: EventRepository;
    readonly timeZones: Pick<TimeZones, "family">;
  }) {
    this.#changeEvent = dependencies.changeEvent;
    this.#events = dependencies.events;
    this.#timeZones = dependencies.timeZones;
  }

  /**
   * Throws what `ChangeEvent` does, `InvalidEvent` for a change that would lose something, and
   * `PlaceLinkNotAvailable` for a new place where `placeLinks`, the links as the assistant sees
   * them, don't show which one it replaces.
   */
  execute(
    actor: Actor,
    { eventId, key }: OccurrenceName,
    changes: SafeChanges,
    placeLinks: PlaceLinks,
  ): SafelyChanged {
    const series = visibleEvent(this.#events, actor, eventId);
    const { repeat } = series.event;
    const before = key === null ? series.event : occurrenceAt(series, key);
    if (before === undefined) throw new OccurrenceNotFound();
    if (repeat !== null) requireNothingLost(series, key, changes);
    if (
      changes.place !== undefined &&
      before.placeLink !== null &&
      placeLinks.availableTitle(actor, before.placeLink) === undefined
    ) {
      throw new PlaceLinkNotAvailable();
    }
    const fieldChanges = this.#fieldChangesOf(before, changes);
    if (isUnchangedBy({ ...before, repeat }, fieldChanges)) {
      const state = { ...before, repeat };
      return { event: series.event, before: state, after: state };
    }
    const shown = this.#changeEvent.execute(actor, eventId, {
      ...(key === null ? {} : { scope: "this" as const, occurrence: key }),
      changes: fieldChanges,
    });
    return {
      event: shown.event,
      before: { ...before, repeat },
      after: { ...(key === null ? shown.event : shown.occurrence), repeat: shown.event.repeat },
    };
  }

  #fieldChangesOf(before: EventFields, changes: SafeChanges): FieldChanges {
    const { title, description, place, participantIds, times, repeat } = changes;
    return {
      title,
      description,
      participantIds,
      repeat,
      ...(place === undefined ? {} : { place, placeLink: null }),
      ...(times === undefined ? {} : timesIn(times, before.timeZone, this.#timeZones.family())),
    };
  }
}

/** Whether every field given is as it was, so that no change is recorded or told to anyone. */
function isUnchangedBy(before: EventState, changes: FieldChanges): boolean {
  const old: Readonly<Record<string, unknown>> = { ...before };
  return Object.entries(changes).every(
    ([field, value]) => value === undefined || isDeepStrictEqual(value, old[field]),
  );
}

/** The times, given on the family's clock, on that of the zone the event keeps. */
function timesIn(times: EventTimes, ownZone: string | null, familyZone: string): EventTimes {
  if (times.allDay || ownZone === null || ownZone === familyZone) return times;
  const onOwnClock = (local: string): string => localOf(instantOf(local, familyZone), ownZone);
  return {
    allDay: false,
    startLocal: onOwnClock(times.startLocal),
    endLocal: onOwnClock(times.endLocal),
  };
}

function requireNothingLost(series: EventSeries, key: string | null, changes: SafeChanges): void {
  if (changes.repeat !== undefined) {
    throw new InvalidEvent("How an event repeats can only be changed in the app.");
  }
  if (key !== null) return;
  if (changes.times !== undefined) {
    throw new InvalidEvent(
      "The times of every day of a repeating event can only be changed in the app. Here, one day is moved at a time, by its own id.",
    );
  }
  // A change of every day replaces these in the days changed apart, whose own the answer can't give.
  const replaced = (["title", "description", "place", "participantIds"] as const).filter(
    (field) => changes[field] !== undefined,
  );
  const { event, changedOccurrences } = series;
  const hasItsOwn = changedOccurrences.some((changed) =>
    replaced.some((field) => valueOf(changed, field) !== valueOf(event, field)),
  );
  if (hasItsOwn) {
    throw new InvalidEvent(
      "Some days of this event have their own text or people, which changing every day would replace. Change it one day at a time, by each day's id, or in the app.",
    );
  }
}

function valueOf(
  fields: EventFields,
  field: "title" | "description" | "place" | "participantIds",
): string {
  if (field === "place") return JSON.stringify([fields.place, fields.placeLink]);
  if (field === "participantIds") return fields.participantIds.toSorted().join(" ");
  return fields[field];
}
