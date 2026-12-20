import {
  fieldsOf,
  validateBirthYear,
  validateEvent,
  type CalendarEvent,
  type ChangedOccurrence,
  type EventCategory,
  type EventFields,
  type PlaceLink,
  type Repeat,
  type SeriesChanges,
} from "../domain/event.ts";

/** What a change asks for; a field left out stays as it is. */
export interface FieldChanges {
  readonly title?: string | undefined;
  readonly description?: string | undefined;
  readonly place?: string | undefined;
  /** The place as a link, or null for none. */
  readonly placeLink?: PlaceLink | null | undefined;
  readonly category?: EventCategory | undefined;
  readonly allDay?: boolean | undefined;
  readonly startLocal?: string | undefined;
  readonly endLocal?: string | undefined;
  /** A timed event's zone; ignored for an all-day event. */
  readonly timeZone?: string | undefined;
  readonly participantIds?: readonly string[] | undefined;
  /** How the series repeats from here on, or null to stop it. */
  readonly repeat?: Repeat | null | undefined;
  /** A Birthday's year of birth, or null for none; the series', never one occurrence's. */
  readonly birthYear?: number | null | undefined;
}

type Writable<Type> = { -readonly [Key in keyof Type]: Type[Key] };

/**
 * The changes as the domain takes them, made against `current`: an all-day event has no zone,
 * and a timed one keeps its own, or takes the family's when it had none.
 */
export function seriesChangesOf(
  current: EventFields,
  changes: FieldChanges,
  familyZone: string,
): SeriesChanges {
  const made: Writable<SeriesChanges> = {};
  if (changes.title !== undefined) made.title = changes.title;
  if (changes.description !== undefined) made.description = changes.description;
  if (changes.place !== undefined) made.place = changes.place;
  if (changes.placeLink !== undefined) made.placeLink = changes.placeLink;
  if (changes.category !== undefined) made.category = changes.category;
  if (changes.allDay !== undefined) made.allDay = changes.allDay;
  if (changes.startLocal !== undefined) made.startLocal = changes.startLocal;
  if (changes.endLocal !== undefined) made.endLocal = changes.endLocal;
  if (changes.participantIds !== undefined) made.participantIds = changes.participantIds;
  if (changes.repeat !== undefined) made.repeat = changes.repeat;
  const allDay = changes.allDay ?? current.allDay;
  if (allDay) {
    if (current.timeZone !== null) made.timeZone = null;
  } else if (changes.timeZone !== undefined) {
    made.timeZone = changes.timeZone;
  } else if (current.timeZone === null) {
    made.timeZone = familyZone;
  }
  return made;
}

/** The fields with the changes made, without the repeat. */
export function withChanges(fields: EventFields, changes: SeriesChanges): EventFields {
  const { repeat: _repeat, ...own } = changes;
  return fieldsOf({ ...fields, ...own });
}

/**
 * The changes a series passes on to its changed occurrences: those that aren't of its schedule,
 * as a changed occurrence keeps its own times.
 */
export function sharedChanges(changes: SeriesChanges): Partial<EventFields> {
  const shared: Writable<Partial<EventFields>> = {};
  if (changes.title !== undefined) shared.title = changes.title;
  if (changes.description !== undefined) shared.description = changes.description;
  if (changes.place !== undefined) shared.place = changes.place;
  if (changes.placeLink !== undefined) shared.placeLink = changes.placeLink;
  if (changes.category !== undefined) shared.category = changes.category;
  if (changes.participantIds !== undefined) shared.participantIds = changes.participantIds;
  return shared;
}

/** Throws for an event, or a changed occurrence of it, that the rules refuse. */
export function validated(event: CalendarEvent, changed: readonly ChangedOccurrence[] = []): void {
  validateEvent(event);
  validateBirthYear(event);
  for (const occurrence of changed) {
    validateEvent({
      ...fieldsOf(occurrence),
      ownerId: event.ownerId,
      private: event.private,
      repeat: null,
    });
  }
}
