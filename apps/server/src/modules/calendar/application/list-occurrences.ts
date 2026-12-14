import { CalendarError } from "../domain/errors.ts";
import { addDays, instantOf } from "../domain/event-time.ts";
import { expandOccurrences, type Occurrence } from "../domain/recurrence.ts";
import type { EventRepository } from "../ports/event-repository.ts";
import type { TimeZones } from "../ports/time-zones.ts";
import type { Actor } from "./actor.ts";

/** A range of days the list refuses: one that ends before it starts, or one too long. */
export class InvalidOccurrenceRange extends CalendarError {
  override readonly name = "InvalidOccurrenceRange";
}

/** The days to list, each `YYYY-MM-DD`, and whose occurrences. */
export interface OccurrenceRangeRequest {
  readonly from: string;
  readonly to: string;
  /** The zone the days are cut in; the family's when left out. */
  readonly timeZone?: string | undefined;
  /** Only the occurrences the caller takes part in. */
  readonly takingPart?: boolean | undefined;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The occurrences of the events the actor sees that overlap the days `from` to `to`, by start, an
 * all-day one first on its day: the days are cut in the zone, and all-day occurrences sit on its
 * days. Storage only narrows the events down; each occurrence is worked out by the domain.
 */
export class ListOccurrences {
  readonly #events: EventRepository;
  readonly #timeZones: TimeZones;
  readonly #maxDays: number;

  constructor(events: EventRepository, timeZones: TimeZones, maxDays: number) {
    this.#events = events;
    this.#timeZones = timeZones;
    this.#maxDays = maxDays;
  }

  /** Throws `InvalidOccurrenceRange` for a range that ends before it starts, or longer than the most days. */
  execute(actor: Actor, request: OccurrenceRangeRequest): Occurrence[] {
    if (request.to < request.from) {
      throw new InvalidOccurrenceRange("The range ends before it starts.");
    }
    const days = (Date.parse(request.to) - Date.parse(request.from)) / DAY_MS + 1;
    if (days > this.#maxDays) {
      throw new InvalidOccurrenceRange(`A range covers at most ${String(this.#maxDays)} days.`);
    }
    const timeZone = request.timeZone ?? this.#timeZones.family();
    const range = {
      from: instantOf(request.from, timeZone),
      to: instantOf(addDays(request.to, 1), timeZone),
      timeZone,
    };
    return this.#events
      .inRange(actor.familyId, actor.memberId, range)
      .flatMap((series) => expandOccurrences(series, range))
      .filter(
        (occurrence) =>
          request.takingPart !== true || occurrence.participantIds.includes(actor.memberId),
      )
      .toSorted(byStart);
  }
}

function byStart(one: Occurrence, other: Occurrence): number {
  return (
    one.start.getTime() - other.start.getTime() ||
    Number(other.allDay) - Number(one.allDay) ||
    one.title.localeCompare(other.title) ||
    (one.eventId < other.eventId ? -1 : one.eventId > other.eventId ? 1 : 0)
  );
}
