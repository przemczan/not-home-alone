import { textMatches } from "../../../platform/search/word-match.ts";
import type { DateRange } from "../domain/birthdays.ts";
import { instantOf, localDateOf, localOf } from "../domain/event-time.ts";
import { maySee } from "../domain/event-permissions.ts";
import { outsideOccurrenceNameOf, type OutsideOccurrenceName } from "../domain/occurrence-id.ts";
import { outsideDaysShown } from "../domain/outside-range.ts";
import type { Clock } from "../ports/clock.ts";
import type {
  OutsideCalendarRepository,
  StoredOutsideOccurrence,
} from "../ports/outside-calendar-repository.ts";
import type { Actor } from "./actor.ts";
import { momentsOf } from "./occurrence-range.ts";

type OutsideViewer = Pick<Actor, "familyId" | "memberId">;

/** An occurrence of an outside calendar's event. */
export interface OutsideItem {
  readonly kind: "outside";
  readonly occurrence: StoredOutsideOccurrence;
  readonly calendarName: string;
  /** When it starts, an all-day one at its day's start in the zone the days are cut in. */
  readonly start: Date;
  /** Its times on that zone's wall clock; an all-day one's first and last day. */
  readonly startLocal: string;
  readonly endLocal: string;
  /** Null for an all-day one. */
  readonly timeZone: string | null;
}

/**
 * How many of the coming occurrences a search looks through, shared out among the calendars: these
 * can hold 20,000 each, of texts a stranger wrote.
 */
const MOST_SEARCHED = 5000;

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
  on(actor: OutsideViewer, requested: DateRange, timeZone: string): OutsideItem[] {
    const shown = outsideDaysShown(this.#clock.now(), timeZone);
    const days = {
      from: requested.from > shown.from ? requested.from : shown.from,
      to: requested.to < shown.to ? requested.to : shown.to,
    };
    if (days.from > days.to) return [];
    const names = this.#namesOfShown(actor);
    const range = momentsOf(days, timeZone);
    return this.#calendars
      .occurrencesNear(actor.familyId, [...names.keys()], range)
      .filter((occurrence) => isOn(occurrence, days, range))
      .map((occurrence) => itemOf(occurrence, names, timeZone));
  }

  /** The occurrence of the name, when `on` would list it and no refresh gave its id to another. */
  find(
    actor: OutsideViewer,
    { id, start }: OutsideOccurrenceName,
    timeZone: string,
  ): OutsideItem | undefined {
    const names = this.#namesOfShown(actor);
    const days = outsideDaysShown(this.#clock.now(), timeZone);
    const occurrence = this.#calendars.findOccurrence(actor.familyId, [...names.keys()], id);
    return occurrence !== undefined &&
      outsideOccurrenceNameOf(occurrence).start === start &&
      isOn(occurrence, days, momentsOf(days, timeZone))
      ? itemOf(occurrence, names, timeZone)
      : undefined;
  }

  /**
   * The events from today on whose texts hold every word, the soonest first; events with the same
   * texts, such as one that repeats, are found once.
   */
  matching(
    actor: OutsideViewer,
    words: readonly string[],
    timeZone: string,
    limit: number,
  ): OutsideItem[] {
    const names = this.#namesOfShown(actor);
    if (words.length === 0 || names.size === 0) return [];
    const now = this.#clock.now();
    const days = { from: localDateOf(now, timeZone), to: outsideDaysShown(now, timeZone).to };
    const range = momentsOf(days, timeZone);
    const mostOfEach = Math.floor(MOST_SEARCHED / names.size);
    return [...names.keys()]
      .flatMap((calendarId) => {
        const tried = new Set<string>();
        return this.#calendars
          .nextOccurrences(actor.familyId, calendarId, range, mostOfEach)
          .filter((occurrence) => {
            if (!isOn(occurrence, days, range)) return false;
            const { title, place, description } = occurrence.texts;
            const text = [title, place, description].join("\n");
            if (tried.has(text)) return false;
            tried.add(text);
            return textMatches(text, words);
          });
      })
      .map((occurrence) => itemOf(occurrence, names, timeZone))
      .toSorted((one, other) => one.start.getTime() - other.start.getTime())
      .slice(0, limit);
  }

  /** The names of the calendars the actor sees and doesn't hide, by id. */
  #namesOfShown(actor: OutsideViewer): ReadonlyMap<string, string> {
    const hidden = this.#calendars.hiddenBy(actor.familyId, actor.memberId);
    return new Map(
      this.#calendars
        .list(actor.familyId)
        .filter((calendar) => maySee(actor, calendar) && !hidden.has(calendar.id))
        .map((calendar) => [calendar.id, calendar.name]),
    );
  }
}

function itemOf(
  occurrence: StoredOutsideOccurrence,
  names: ReadonlyMap<string, string>,
  timeZone: string,
): OutsideItem {
  const calendarName = names.get(occurrence.calendarId) ?? "";
  if (occurrence.allDay) {
    const { startDate, endDate } = occurrence;
    return {
      kind: "outside",
      occurrence,
      calendarName,
      start: instantOf(startDate, timeZone),
      startLocal: startDate,
      endLocal: endDate,
      timeZone: null,
    };
  }
  return {
    kind: "outside",
    occurrence,
    calendarName,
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
