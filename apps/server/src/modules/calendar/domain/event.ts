import { Temporal } from "temporal-polyfill";
import {
  addDays,
  addDuration,
  dateOf,
  durationOf,
  isLocalDate,
  isLocalDateTime,
  isTimeZone,
  wallClockOf,
  weekdayOf,
} from "./event-time.ts";
import {
  BirthYearNotAllowed,
  EventEndsBeforeStart,
  InvalidEvent,
  ParticipantNotAllowed,
  RepeatNotOnStart,
} from "./errors.ts";
import { occurrencesBefore } from "./recurrence.ts";

/** A fixed list (docs/calendar/decisions/0008-events-core-as-built.md), `event` by default. */
export const eventCategories = [
  "event",
  "birthday",
  "anniversary",
  "appointment",
  "sport",
  "meeting",
  "bill",
  "holiday",
  "other",
] as const;
export type EventCategory = (typeof eventCategories)[number];

/** How a series ends: never, after its last day, or after a number of occurrences. */
export type RepeatEnd =
  | { readonly kind: "never" }
  /** No occurrence starts after `date`, a day on the event's wall clock. */
  | { readonly kind: "on"; readonly date: string }
  /** `times` occurrences in all, the first included, as RFC 5545's COUNT counts them. */
  | { readonly kind: "after"; readonly times: number };

/** How an event repeats (docs/calendar/spec.md, An event); weekdays are ISO, 1 Monday to 7 Sunday. */
export type Repeat =
  | { readonly unit: "day"; readonly interval: number; readonly ends: RepeatEnd }
  | {
      readonly unit: "week";
      readonly interval: number;
      readonly weekdays: readonly number[];
      readonly ends: RepeatEnd;
    }
  | {
      readonly unit: "month";
      readonly interval: number;
      readonly dayOfMonth: number;
      readonly ends: RepeatEnd;
    }
  | { readonly unit: "year"; readonly interval: number; readonly ends: RepeatEnd };

/**
 * What an event and each changed occurrence hold of their own. Times are on the event's wall
 * clock: an all-day event's are days, `YYYY-MM-DD`, its end its last day, with no zone; a timed
 * event's are `YYYY-MM-DDTHH:mm` in its IANA zone (docs/calendar/decisions/0004-time-zones.md).
 */
export interface EventFields {
  readonly title: string;
  readonly description: string;
  /** Where it is, as text; empty for none, and always while it has a place link. */
  readonly place: string;
  /** Where it is, as a link to another module's item, such as a family place; null for none. */
  readonly placeLink: PlaceLink | null;
  readonly category: EventCategory;
  readonly allDay: boolean;
  readonly startLocal: string;
  readonly endLocal: string;
  readonly timeZone: string | null;
  /** The members taking part; never who may edit it (docs/calendar/decisions/0006-edit-and-delete.md). */
  readonly participantIds: readonly string[];
}

/**
 * A link to another module's item as an event's place, as it is stored: the module's key and the
 * item's id, never its title or address, which are resolved for each reader
 * (docs/modules/decisions/0017-links-as-built.md).
 */
export interface PlaceLink {
  /** The key of the module the item is in. */
  readonly module: string;
  /** The item's id, in its own module. */
  readonly itemId: string;
}

/** An event, or a repeating event's series, owned by the member who made it. */
export interface CalendarEvent extends EventFields {
  readonly id: string;
  readonly familyId: string;
  readonly ownerId: string;
  readonly private: boolean;
  /** How the series repeats, or null for an event that doesn't. */
  readonly repeat: Repeat | null;
  /**
   * A Birthday event's year of birth, for "Turns N", or null; the series' own, which its changed
   * occurrences share (docs/calendar/decisions/0010-birthdays-as-built.md).
   */
  readonly birthYear: number | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/**
 * One occurrence of a series changed apart from it, a full copy of its fields, keyed by the
 * occurrence's original start. It becomes a RECURRENCE-ID in the feed.
 */
export interface ChangedOccurrence extends EventFields {
  readonly id: string;
  readonly seriesId: string;
  readonly originalStart: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** An event with its changed occurrences and the keys of the occurrences deleted alone. */
export interface EventSeries {
  readonly event: CalendarEvent;
  readonly changedOccurrences: readonly ChangedOccurrence[];
  readonly exclusions: readonly string[];
}

/** What validateEvent checks: an event's fields as they are to be. */
export interface EventDraft extends EventFields {
  readonly ownerId: string;
  readonly private: boolean;
  readonly repeat: Repeat | null;
}

/**
 * Throws for an event the rules refuse: times that don't fit `allDay`, a zone `Intl` doesn't
 * know, an end before the start, a repeat not on the start or ending before it, a place both as
 * text and as a link, or anyone but the owner taking part in a private event. Whether each
 * participant has view or edit, and whether a place link opens, are the application's, which
 * knows the members.
 */
export function validateEvent(draft: EventDraft): void {
  validateTimes(draft);
  if (draft.place !== "" && draft.placeLink !== null) {
    throw new InvalidEvent("An event's place is text or a link, never both.");
  }
  if (draft.repeat !== null) validateRepeat(draft.repeat, draft.startLocal);
  if (draft.private && draft.participantIds.some((memberId) => memberId !== draft.ownerId)) {
    throw new ParticipantNotAllowed("Nobody but its owner takes part in a private event.");
  }
}

/** The earliest year of birth a Birthday event takes. */
export const EARLIEST_BIRTH_YEAR = 1900;

/**
 * Throws `BirthYearNotAllowed` for a year of birth on an event that isn't a Birthday, or one before
 * 1900 or after the year the event starts (docs/calendar/decisions/0010-birthdays-as-built.md).
 */
export function validateBirthYear(
  event: Pick<CalendarEvent, "birthYear" | "category" | "startLocal">,
): void {
  if (event.birthYear === null) return;
  if (event.category !== "birthday") {
    throw new BirthYearNotAllowed("Only a Birthday event has a year of birth.");
  }
  if (
    event.birthYear < EARLIEST_BIRTH_YEAR ||
    event.birthYear > wallClockOf(event.startLocal).year
  ) {
    throw new BirthYearNotAllowed(
      `A year of birth is from ${String(EARLIEST_BIRTH_YEAR)} to the year the event starts.`,
    );
  }
}

/**
 * The year of birth a changed event keeps: the one asked for, or its own while it stays a Birthday;
 * an event that stops being one drops it.
 */
export function keptBirthYear(
  current: number | null,
  requested: number | null | undefined,
  category: EventCategory,
): number | null {
  if (requested !== undefined) return requested;
  return category === "birthday" ? current : null;
}

function validateTimes(fields: EventFields): void {
  if (fields.allDay) {
    if (!isLocalDate(fields.startLocal) || !isLocalDate(fields.endLocal)) {
      throw new InvalidEvent("An all-day event's start and end are days, YYYY-MM-DD.");
    }
    if (fields.timeZone !== null) throw new InvalidEvent("An all-day event has no time zone.");
  } else {
    if (!isLocalDateTime(fields.startLocal) || !isLocalDateTime(fields.endLocal)) {
      throw new InvalidEvent("A timed event's start and end are times, YYYY-MM-DDTHH:mm.");
    }
    if (fields.timeZone === null || !isTimeZone(fields.timeZone)) {
      throw new InvalidEvent("A timed event needs a known IANA time zone.");
    }
  }
  // Temporal refuses `<` on its values; compare is the only way to order them.
  if (
    Temporal.PlainDateTime.compare(wallClockOf(fields.endLocal), wallClockOf(fields.startLocal)) < 0
  ) {
    throw new EventEndsBeforeStart();
  }
}

/** docs/calendar/decisions/0008-events-core-as-built.md: a repeat falls on its start, so the feed's RRULE is valid. */
function validateRepeat(repeat: Repeat, startLocal: string): void {
  if (repeat.unit === "week" && !repeat.weekdays.includes(weekdayOf(startLocal))) {
    throw new RepeatNotOnStart("A weekly repeat's weekdays include the start's weekday.");
  }
  if (repeat.unit === "month" && repeat.dayOfMonth !== wallClockOf(startLocal).day) {
    throw new RepeatNotOnStart("A monthly repeat falls on the start's day of the month.");
  }
  if (repeat.ends.kind === "on" && repeat.ends.date < dateOf(startLocal)) {
    throw new InvalidEvent("A repeat ends on or after its first day.");
  }
}

/** A series cut at an occurrence: the part before it, and the series from it on. */
export interface SeriesSplit {
  /** The old series' repeat, ending before the occurrence. */
  readonly ended: Repeat;
  /** The new series' fields and repeat, from the occurrence on, with the changes made. */
  readonly following: EventFields & { readonly repeat: Repeat | null };
}

/** The changes "this and following" makes to the series from the occurrence on. */
export type SeriesChanges = Partial<EventFields> & { readonly repeat?: Repeat | null };

/**
 * Splits a series at the occurrence `key`, not its first: the old series ends the day before it,
 * and a new one starts there with the changes. An "after N times" end is split into the k
 * occurrences before the key and N − k from it, unless the changes give a repeat of their own
 * (docs/calendar/decisions/0008-events-core-as-built.md).
 */
export function splitSeries(series: EventSeries, key: string, changes: SeriesChanges): SeriesSplit {
  const { event } = series;
  if (event.repeat === null) throw new InvalidEvent("Only a repeating event is split.");
  if (key <= event.startLocal) {
    throw new InvalidEvent("A series is split after its first occurrence.");
  }
  const ends = event.repeat.ends;
  const before = ends.kind === "after" ? occurrencesBefore(event, key) : 0;
  const ended: Repeat = {
    ...event.repeat,
    ends: ends.kind === "after" ? { kind: "after", times: before } : endedBefore(key),
  };
  const keptRepeat: Repeat =
    ends.kind === "after"
      ? { ...event.repeat, ends: { kind: "after", times: Math.max(ends.times - before, 1) } }
      : event.repeat;
  const following = {
    ...fieldsOf(event),
    startLocal: key,
    endLocal: addDuration(key, durationOf(event)),
    repeat: keptRepeat,
    ...changes,
  };
  return { ended, following };
}

function endedBefore(key: string): RepeatEnd {
  return { kind: "on", date: addDays(dateOf(key), -1) };
}

/** An event's or an occurrence's times, all day or not. */
export type EventTimes = Pick<EventFields, "allDay" | "startLocal" | "endLocal">;

/**
 * Where a series' start goes when one of its occurrences, starting at `shownStart`, is moved to
 * `moved` for the whole series: as many days as the occurrence moved, at its new time of day, all
 * day or not, lasting as long as it now does
 * (docs/calendar/decisions/0008-events-core-as-built.md). Given an occurrence's key instead, it
 * gives where that key goes.
 */
export function movedWith(
  seriesStart: string,
  shownStart: string,
  moved: EventTimes,
): Pick<EventFields, "startLocal" | "endLocal"> {
  const days = Temporal.PlainDate.from(dateOf(moved.startLocal)).since(
    Temporal.PlainDate.from(dateOf(shownStart)),
  ).days;
  const date = addDays(dateOf(seriesStart), days);
  const startLocal = moved.allDay ? date : `${date}${moved.startLocal.slice(date.length)}`;
  return { startLocal, endLocal: addDuration(startLocal, durationOf(moved)) };
}

/** An event's own fields, without its identity, owner or repeat. */
export function fieldsOf(fields: EventFields): EventFields {
  return {
    title: fields.title,
    description: fields.description,
    place: fields.place,
    placeLink: fields.placeLink,
    category: fields.category,
    allDay: fields.allDay,
    startLocal: fields.startLocal,
    endLocal: fields.endLocal,
    timeZone: fields.timeZone,
    participantIds: fields.participantIds,
  };
}

/** Whether the changes move the series' schedule: its times, zone or repeat. */
export function changesSchedule(event: CalendarEvent, changes: SeriesChanges): boolean {
  return (
    (changes.allDay !== undefined && changes.allDay !== event.allDay) ||
    (changes.startLocal !== undefined && changes.startLocal !== event.startLocal) ||
    (changes.endLocal !== undefined && changes.endLocal !== event.endLocal) ||
    (changes.timeZone !== undefined && changes.timeZone !== event.timeZone) ||
    (changes.repeat !== undefined && !sameRepeat(changes.repeat, event.repeat))
  );
}

function sameRepeat(one: Repeat | null, other: Repeat | null): boolean {
  return repeatText(one) === repeatText(other);
}

/** One text per rule, whatever the order of its fields and weekdays. */
function repeatText(repeat: Repeat | null): string {
  if (repeat === null) return "none";
  const day =
    repeat.unit === "week"
      ? repeat.weekdays.toSorted((one, other) => one - other).join(",")
      : repeat.unit === "month"
        ? String(repeat.dayOfMonth)
        : "";
  const ends =
    repeat.ends.kind === "on"
      ? repeat.ends.date
      : repeat.ends.kind === "after"
        ? String(repeat.ends.times)
        : "";
  return [repeat.unit, String(repeat.interval), day, repeat.ends.kind, ends].join("|");
}
