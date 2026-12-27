import type {
  FoundItem,
  ItemsMadeThrough,
  ModuleSearch,
  SearchContext,
} from "../../../platform/modules/index.ts";
import { normalisedName, wordsOf } from "../../../platform/search/word-match.ts";
import { dayPath, occurrencePath } from "../domain/event-path.ts";
import { dateOf } from "../domain/event-time.ts";
import { occurrenceIdOf, outsideOccurrenceIdOf } from "../domain/occurrence-id.ts";
import { isOver, type Occurrence } from "../domain/recurrence.ts";
import type { Clock } from "../ports/clock.ts";
import type { Members } from "../ports/members.ts";
import type { PlaceLinks } from "../ports/place-links.ts";
import type { TimeZones } from "../ports/time-zones.ts";
import { actorOf } from "./actor.ts";
import { writerOf } from "./event-writer.ts";
import { familyTimesOf, type FamilyTimes } from "./family-times.ts";
import type { OutsideEvents, OutsideItem } from "./outside-events.ts";
import { reachedPlaceLinks } from "./reached-place-links.ts";
import type { SearchEvents } from "./search-events.ts";

export interface EventsSearchDependencies {
  readonly searchEvents: SearchEvents;
  readonly outsideEvents: OutsideEvents;
  readonly placeLinks: PlaceLinks;
  readonly members: Pick<Members, "permissionOf">;
  readonly timeZones: Pick<TimeZones, "family">;
  readonly madeThrough: Pick<ItemsMadeThrough, "of">;
  readonly clock: Clock;
}

/**
 * Events in the search across modules, as the calendar's own search finds them. Each one's text
 * starts with when it is, which tells two of the same name apart. Outside events come after the
 * family's own that aren't over, so a stranger's calendar can't crowd those out.
 */
export class EventsSearch implements ModuleSearch {
  readonly #dependencies: EventsSearchDependencies;

  constructor(dependencies: EventsSearchDependencies) {
    this.#dependencies = dependencies;
  }

  find({
    familyId,
    member,
    query,
    limit,
    outsideCalendars,
    reaches,
  }: SearchContext): readonly FoundItem[] {
    const { searchEvents, outsideEvents, members, timeZones, madeThrough, clock } =
      this.#dependencies;
    const placeLinks = reachedPlaceLinks(this.#dependencies.placeLinks, reaches);
    const actor = actorOf({ familyId, ...member }, members);
    const timeZone = timeZones.family();
    const own = searchEvents.execute(actor, query, undefined, placeLinks).items.slice(0, limit);
    const through = madeThrough.of(own.map(({ occurrence }) => occurrence.eventId));
    const itemOf = (occurrence: Occurrence): FoundItem => ({
      kind: "event",
      itemId: occurrenceIdOf(occurrence),
      title: occurrence.title,
      path: occurrencePath(occurrence.eventId, occurrence.key),
      text: textOf(
        familyTimesOf(occurrence, timeZone),
        occurrence.placeLink === null
          ? occurrence.place
          : (placeLinks.availableTitle(actor, occurrence.placeLink) ?? ""),
        occurrence.description,
      ),
      writer: writerOf(occurrence, through.get(occurrence.eventId)),
    });
    const now = clock.now();
    const isPast = ({ occurrence }: { readonly occurrence: Occurrence }): boolean =>
      isOver(occurrence, now);
    const outside = outsideCalendars
      ? outsideEvents.matching(actor, wordsOf(normalisedName(query)), timeZone, limit)
      : [];
    return [
      ...own.filter((item) => !isPast(item)).map(({ occurrence }) => itemOf(occurrence)),
      ...outside.map((item) => outsideItemOf(item, timeZone)),
      ...own.filter(isPast).map(({ occurrence }) => itemOf(occurrence)),
    ].slice(0, limit);
  }
}

function outsideItemOf(item: OutsideItem, timeZone: string): FoundItem {
  const { allDay, texts } = item.occurrence;
  return {
    kind: "event",
    itemId: outsideOccurrenceIdOf(item.occurrence),
    title: texts.title,
    path: dayPath(dateOf(item.startLocal)),
    text: textOf(familyTimesOf({ ...item, allDay }, timeZone), texts.place, texts.description),
    writer: { kind: "outside", name: item.calendarName },
  };
}

function textOf(times: FamilyTimes, place: string, description: string): string {
  const [from, to] = "start" in times ? [times.start, times.end] : [times.firstDay, times.lastDay];
  const when = from === to ? from : `${from} to ${to}`;
  return [when, place, description].filter((part) => part !== "").join("\n");
}
