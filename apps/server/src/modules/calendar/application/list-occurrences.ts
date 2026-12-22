import { turnsOn } from "../domain/birthdays.ts";
import { addDays, dateOf, instantOf } from "../domain/event-time.ts";
import { expandOccurrences, type Occurrence } from "../domain/recurrence.ts";
import type { EventRepository } from "../ports/event-repository.ts";
import type { Members } from "../ports/members.ts";
import type { TimeZones } from "../ports/time-zones.ts";
import type { Actor } from "./actor.ts";
import { profileBirthdayItems, type ProfileBirthdayItem } from "./birthdays.ts";
import { checkedRange } from "./occurrence-range.ts";

/** The days to list, each `YYYY-MM-DD`, and whose occurrences. */
export interface OccurrenceRangeRequest {
  readonly from: string;
  readonly to: string;
  /** The zone the days are cut in; the family's when left out. */
  readonly timeZone?: string | undefined;
  /** Only the occurrences the caller takes part in. */
  readonly takingPart?: boolean | undefined;
}

/** An occurrence of an event, with the age a Birthday event's turns that day. */
export interface EventItem {
  readonly kind: "event";
  readonly occurrence: Occurrence;
  readonly turns: number | null;
}

/** What a range of the calendar shows: occurrences of events, and members' profile birthdays. */
export type CalendarItem = EventItem | ProfileBirthdayItem;

/**
 * The occurrences of the events the actor sees that overlap the days `from` to `to`, and the
 * members' profile birthdays on them, by start, an all-day one first on its day: the days are cut
 * in the zone, and all-day occurrences sit on its days. Storage only narrows the events down; each
 * occurrence is worked out by the domain. "Only events I take part in" keeps profile birthdays,
 * which are the whole family's (docs/calendar/decisions/0010-birthdays-as-built.md).
 */
export class ListOccurrences {
  readonly #events: EventRepository;
  readonly #members: Pick<Members, "list">;
  readonly #timeZones: TimeZones;
  readonly #maxDays: number;

  constructor(
    events: EventRepository,
    members: Pick<Members, "list">,
    timeZones: TimeZones,
    maxDays: number,
  ) {
    this.#events = events;
    this.#members = members;
    this.#timeZones = timeZones;
    this.#maxDays = maxDays;
  }

  /** Throws `InvalidOccurrenceRange` for a range that ends before it starts, or longer than the most days. */
  execute(actor: Actor, request: OccurrenceRangeRequest): CalendarItem[] {
    checkedRange(request, this.#maxDays);
    const timeZone = request.timeZone ?? this.#timeZones.family();
    const range = {
      from: instantOf(request.from, timeZone),
      to: instantOf(addDays(request.to, 1), timeZone),
      timeZone,
    };
    const events = this.#events
      .inRange(actor.familyId, actor.memberId, range)
      .flatMap((series) => expandOccurrences(series, range))
      .filter(
        (occurrence) =>
          request.takingPart !== true || occurrence.participantIds.includes(actor.memberId),
      )
      .map(eventItemOf);
    const birthdays = profileBirthdayItems(this.#members.list(), request);
    const startOf = (item: CalendarItem): Date =>
      item.kind === "event" ? item.occurrence.start : instantOf(item.date, timeZone);
    return [...events, ...birthdays].toSorted(
      (one, other) => startOf(one).getTime() - startOf(other).getTime() || byShownOrder(one, other),
    );
  }
}

export function eventItemOf(occurrence: Occurrence): EventItem {
  return {
    kind: "event",
    occurrence,
    turns:
      occurrence.category === "birthday"
        ? turnsOn(occurrence.birthYear, dateOf(occurrence.startLocal))
        : null,
  };
}

/** On the same start, all-day items first, then by title or name, then by event. */
function byShownOrder(one: CalendarItem, other: CalendarItem): number {
  return (
    Number(allDayOf(other)) - Number(allDayOf(one)) ||
    titleOf(one).localeCompare(titleOf(other)) ||
    (idOf(one) < idOf(other) ? -1 : idOf(one) > idOf(other) ? 1 : 0)
  );
}

function allDayOf(item: CalendarItem): boolean {
  return item.kind === "birthday" || item.occurrence.allDay;
}

function titleOf(item: CalendarItem): string {
  return item.kind === "birthday" ? item.displayName : item.occurrence.title;
}

function idOf(item: CalendarItem): string {
  return item.kind === "birthday" ? item.id : item.occurrence.eventId;
}
