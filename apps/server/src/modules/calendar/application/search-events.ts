import { normalisedName, textMatches, wordsOf } from "../../../platform/search/word-match.ts";
import type { EventFields, EventSeries, PlaceLink } from "../domain/event.ts";
import { currentOccurrence, isOver, occurrenceAt, type Occurrence } from "../domain/recurrence.ts";
import type { Clock } from "../ports/clock.ts";
import type { EventRepository } from "../ports/event-repository.ts";
import type { PlaceLinks } from "../ports/place-links.ts";
import type { TimeZones } from "../ports/time-zones.ts";
import type { Actor } from "./actor.ts";
import { eventItemOf, type EventItem } from "./list-occurrences.ts";
import { parseSearchCursor, searchCursorOf, type SearchPlace } from "./search-cursor.ts";

/** Before any event, so a search leaves no past one out. */
const EARLIEST_MOMENT = new Date(-8.64e15);

/** One page of the events found: those not over yet, the soonest first, then the latest past ones. */
export interface FoundEventsPage {
  readonly items: readonly EventItem[];
  /** How many are found in all. */
  readonly total: number;
  /** Where the next page starts; null when this is the last. */
  readonly nextCursor: string | null;
}

type MatchesSearch = (fields: EventFields) => boolean;

/**
 * Finds the events the member sees by title, description and place, a linked place by its title as
 * they see it now (docs/calendar/spec.md#search). Members' profile birthdays aren't among them.
 */
export class SearchEvents {
  readonly #events: EventRepository;
  readonly #placeLinks: PlaceLinks;
  readonly #timeZones: TimeZones;
  readonly #clock: Clock;
  readonly #pageSize: number;

  constructor(
    dependencies: {
      readonly events: EventRepository;
      readonly placeLinks: PlaceLinks;
      readonly timeZones: TimeZones;
      readonly clock: Clock;
    },
    pageSize: number,
  ) {
    this.#events = dependencies.events;
    this.#placeLinks = dependencies.placeLinks;
    this.#timeZones = dependencies.timeZones;
    this.#clock = dependencies.clock;
    this.#pageSize = pageSize;
  }

  /**
   * Throws `InvalidSearchCursor` for a cursor no page gave. `placeLinks` are the links as they are
   * searched, which for a member's assistant are fewer than the member's own.
   */
  execute(
    actor: Actor,
    query: string,
    cursor: string | undefined,
    placeLinks: PlaceLinks = this.#placeLinks,
  ): FoundEventsPage {
    const present = this.#clock.now();
    const after = cursor === undefined ? undefined : parseSearchCursor(cursor, present);
    // Every page is worked out as of the first one's moment, so an event that ends between two
    // pages doesn't move from one half of the results to the other.
    const now = after?.now ?? present;
    const words = wordsOf(normalisedName(query));
    if (words.length === 0) return { items: [], total: 0, nextCursor: null };
    const matches = matcher(actor, words, placeLinks);
    const timeZone = this.#timeZones.family();
    const found = this.#events
      .seenFrom(actor.familyId, actor.memberId, EARLIEST_MOMENT)
      .flatMap((series) => foundIn(series, matches, now, timeZone))
      .map((occurrence) => ({ occurrence, place: placeOf(occurrence, now) }))
      .toSorted((one, other) => byPlace(one.place, other.place));
    const rest =
      after === undefined ? found : found.filter(({ place }) => byPlace(place, after.place) > 0);
    const page = rest.slice(0, this.#pageSize);
    const last = page.at(-1);
    return {
      items: page.map(({ occurrence }) => eventItemOf(occurrence)),
      total: found.length,
      nextCursor:
        rest.length > page.length && last !== undefined
          ? searchCursorOf({ now, place: last.place })
          : null,
    };
  }
}

function matcher(actor: Actor, words: readonly string[], placeLinks: PlaceLinks): MatchesSearch {
  const titles = new Map<string, string>();
  const titleOf = (link: PlaceLink): string => {
    const key = `${link.module}:${link.itemId}`;
    const title = titles.get(key) ?? placeLinks.availableTitle(actor, link) ?? "";
    titles.set(key, title);
    return title;
  };
  return ({ title, description, place, placeLink }) =>
    textMatches(
      [title, description, place, placeLink === null ? "" : titleOf(placeLink)].join("\n"),
      words,
    );
}

/**
 * What the search finds of one event: when its own text matches, the event once, at an occurrence
 * that matches too; otherwise each occurrence changed apart whose text does.
 */
function foundIn(
  series: EventSeries,
  matches: MatchesSearch,
  now: Date,
  timeZone: string,
): Occurrence[] {
  const changed = Map.groupBy(series.changedOccurrences, matches);
  const keysOf = (matching: boolean): string[] =>
    (changed.get(matching) ?? []).map((one) => one.originalStart);
  const found = matches(series.event)
    ? [currentOccurrence(series, now, timeZone, new Set(keysOf(false)))]
    : keysOf(true).map((key) => occurrenceAt(series, key, timeZone));
  return found.filter((occurrence) => occurrence !== undefined);
}

function placeOf(occurrence: Occurrence, now: Date): SearchPlace {
  return {
    over: isOver(occurrence, now),
    start: occurrence.start,
    eventId: occurrence.eventId,
    key: occurrence.key ?? "",
  };
}

/** Not over yet before over; then the soonest first, or the latest of those over. */
function byPlace(one: SearchPlace, other: SearchPlace): number {
  const byStart = one.start.getTime() - other.start.getTime();
  return (
    Number(one.over) - Number(other.over) ||
    (one.over ? -byStart : byStart) ||
    byText(one.eventId, other.eventId) ||
    byText(one.key, other.key)
  );
}

function byText(one: string, other: string): number {
  return one < other ? -1 : one > other ? 1 : 0;
}
