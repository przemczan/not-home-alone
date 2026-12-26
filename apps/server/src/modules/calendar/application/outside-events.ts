import type { DateRange } from "../domain/birthdays.ts";
import { instantOf, localOf } from "../domain/event-time.ts";
import { maySee } from "../domain/event-permissions.ts";
import { outsideDaysShown } from "../domain/outside-range.ts";
import type { Clock } from "../ports/clock.ts";
import type {
  OutsideCalendarRepository,
  StoredOutsideOccurrence,
} from "../ports/outside-calendar-repository.ts";
import type { Actor } from "./actor.ts";
import { momentsOf } from "./occurrence-range.ts";

/** An occurrence of an outside calendar's event. */
export interface OutsideItem {
  readonly kind: "outside";
  readonly occurrence: StoredOutsideOccurrence;
  /** When it starts, an all-day one at its day's start in the zone the days are cut in. */
  readonly start: Date;
  /** Its times on that zone's wall clock; an all-day one's first and last day. */
  readonly startLocal: string;
  readonly endLocal: string;
  /** Null for an all-day one. */
  readonly timeZone: string | null;
}

/** The outside events a member sees, read from what the calendars' last good refreshes kept. */
export class OutsideEvents {
  readonly #calendars: OutsideCalendarRepository;
  readonly #clock: Clock;

  constructor(calendars: OutsideCalendarRepository, clock: Clock) {
    this.#calendars = calendars;
    this.#clock = clock;
  }

  /**
   * The occurrences on the days, cut in the zone, of the outside calendars the actor sees and
   * doesn't hide; only those from 1 year back to 2 years ahead
   * (docs/calendar/decisions/0014-outside-calendars.md).
   */
  on(
    actor: Pick<Actor, "familyId" | "memberId">,
    requested: DateRange,
    timeZone: string,
  ): OutsideItem[] {
    const shown = outsideDaysShown(this.#clock.now(), timeZone);
    const days = {
      from: requested.from > shown.from ? requested.from : shown.from,
      to: requested.to < shown.to ? requested.to : shown.to,
    };
    if (days.from > days.to) return [];
    const hidden = this.#calendars.hiddenBy(actor.familyId, actor.memberId);
    const calendarIds = this.#calendars
      .list(actor.familyId)
      .filter((calendar) => maySee(actor, calendar) && !hidden.has(calendar.id))
      .map((calendar) => calendar.id);
    const range = momentsOf(days, timeZone);
    return this.#calendars
      .occurrencesNear(actor.familyId, calendarIds, range)
      .filter((occurrence) => isOn(occurrence, days, range))
      .map((occurrence) => itemOf(occurrence, timeZone));
  }
}

function itemOf(occurrence: StoredOutsideOccurrence, timeZone: string): OutsideItem {
  if (occurrence.allDay) {
    const { startDate, endDate } = occurrence;
    return {
      kind: "outside",
      occurrence,
      start: instantOf(startDate, timeZone),
      startLocal: startDate,
      endLocal: endDate,
      timeZone: null,
    };
  }
  return {
    kind: "outside",
    occurrence,
    start: occurrence.startsAt,
    startLocal: localOf(occurrence.startsAt, timeZone),
    endLocal: localOf(occurrence.endsAt, timeZone),
    timeZone,
  };
}

/** An event with no length is on the day it starts, as the family's own are. */
function isOn(
  occurrence: StoredOutsideOccurrence,
  days: DateRange,
  range: { readonly from: Date; readonly to: Date },
): boolean {
  if (occurrence.allDay) return occurrence.startDate <= days.to && occurrence.endDate >= days.from;
  return (
    occurrence.startsAt < range.to &&
    (occurrence.endsAt > range.from || occurrence.startsAt >= range.from)
  );
}
