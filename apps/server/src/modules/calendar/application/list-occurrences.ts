import { turnsOn } from "../domain/birthdays.ts";
import { dateOf, instantOf } from "../domain/event-time.ts";
import { expandOccurrences, type Occurrence } from "../domain/recurrence.ts";
import type { EventRepository } from "../ports/event-repository.ts";
import type { Members } from "../ports/members.ts";
import type { TimeZones } from "../ports/time-zones.ts";
import type { Viewer } from "./actor.ts";
import { profileBirthdayItems, type ProfileBirthdayItem } from "./birthdays.ts";
import { checkedRange, momentsOf } from "./occurrence-range.ts";
import type { OutsideEvents, OutsideItem } from "./outside-events.ts";

/** The days to list, each `YYYY-MM-DD`, and whose occurrences. */
export interface OccurrenceRangeRequest {
  readonly from: string;
  readonly to: string;
  /** The zone the days are cut in; the family's when left out. */
  readonly timeZone?: string | undefined;
  /** Only the occurrences the caller takes part in; none for an integration session. */
  readonly takingPart?: boolean | undefined;
  /** Whether to add outside calendars' events, which nobody takes part in; a member's only. */
  readonly outside?: boolean | undefined;
}

/** An occurrence of an event, with the age a Birthday event's turns that day. */
export interface EventItem {
  readonly kind: "event";
  readonly occurrence: Occurrence;
  readonly turns: number | null;
}

/**
 * What a range of the calendar shows: occurrences of events, members' profile birthdays and, when
 * asked for, outside calendars' events.
 */
export type CalendarItem = EventItem | ProfileBirthdayItem | OutsideItem;

/**
 * The occurrences of the events the viewer sees that overlap the days `from` to `to`, and the
 * members' profile birthdays on them, by start, an all-day one first on its day: the days are cut
 * in the zone, and all-day occurrences sit on its days. Storage only narrows the events down; each
 * occurrence is worked out by the domain. "Only events I take part in" keeps profile birthdays,
 * which are the whole family's (docs/calendar/decisions/0010-birthdays-as-built.md), and leaves
 * outside events out.
 */
export class ListOccurrences {
  readonly #events: EventRepository;
  readonly #members: Pick<Members, "list">;
  readonly #timeZones: TimeZones;
  readonly #outsideEvents: OutsideEvents;
  readonly #maxDays: number;

  constructor(
    events: EventRepository,
    members: Pick<Members, "list">,
    timeZones: TimeZones,
    outsideEvents: OutsideEvents,
    maxDays: number,
  ) {
    this.#events = events;
    this.#members = members;
    this.#timeZones = timeZones;
    this.#outsideEvents = outsideEvents;
    this.#maxDays = maxDays;
  }

  /** Throws `InvalidOccurrenceRange` for a range that ends before it starts, or longer than the most days. */
  execute(viewer: Viewer, request: OccurrenceRangeRequest): CalendarItem[] {
    checkedRange(request, this.#maxDays);
    const { familyId, memberId } = viewer;
    const timeZone = request.timeZone ?? this.#timeZones.family();
    const range = { ...momentsOf(request, timeZone), timeZone };
    const events = this.#events
      .inRange(familyId, memberId, range)
      .flatMap((series) => expandOccurrences(series, range))
      .filter(
        (occurrence) =>
          request.takingPart !== true ||
          (memberId !== null && occurrence.participantIds.includes(memberId)),
      )
      .map(eventItemOf);
    const birthdays = profileBirthdayItems(this.#members.list(), request);
    const outside =
      request.outside === true && request.takingPart !== true && memberId !== null
        ? this.#outsideEvents.on({ familyId, memberId }, request, timeZone)
        : [];
    const startOf = (item: CalendarItem): Date => {
      if (item.kind === "birthday") return instantOf(item.date, timeZone);
      return item.kind === "event" ? item.occurrence.start : item.start;
    };
    return [...events, ...birthdays, ...outside].toSorted(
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
  if (item.kind === "birthday") return item.displayName;
  return item.kind === "event" ? item.occurrence.title : item.occurrence.texts.title;
}

function idOf(item: CalendarItem): string {
  if (item.kind === "birthday") return item.id;
  return item.kind === "event" ? item.occurrence.eventId : item.occurrence.id;
}
