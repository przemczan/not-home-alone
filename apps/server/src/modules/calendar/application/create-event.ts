import { randomUUID } from "node:crypto";
import type { CalendarEvent, EventCategory, PlaceLink, Repeat } from "../domain/event.ts";
import { mayMake } from "../domain/event-permissions.ts";
import type { Actor } from "./actor.ts";
import { validated } from "./field-changes.ts";
import { checkParticipants } from "./participants.ts";
import { checkPlaceLink } from "./place-link.ts";
import { firstOccurrence, shownAt, type ShownEvent } from "./shown-event.ts";
import { requireAllowed } from "./visible-event.ts";
import type { CalendarWriting } from "./writing.ts";

/** What a new event asks for; the texts come trimmed. */
export interface NewEventRequest {
  readonly title: string;
  readonly description?: string | undefined;
  readonly place?: string | undefined;
  /** The place as a link instead of text; none when left out. */
  readonly placeLink?: PlaceLink | null | undefined;
  /** `event` when left out. */
  readonly category?: EventCategory | undefined;
  readonly allDay: boolean;
  readonly startLocal: string;
  readonly endLocal: string;
  /** A timed event's zone, the family's when left out; ignored for an all-day event. */
  readonly timeZone?: string | undefined;
  readonly participantIds?: readonly string[] | undefined;
  /** Shared when left out. */
  readonly private?: boolean | undefined;
  /** Null or left out: it doesn't repeat. */
  readonly repeat?: Repeat | null | undefined;
  /** A Birthday's year of birth; none when left out. */
  readonly birthYear?: number | null | undefined;
}

/** Makes an event owned by the member, shared unless they make it private. */
export class CreateEvent {
  readonly #writing: CalendarWriting;

  constructor(writing: CalendarWriting) {
    this.#writing = writing;
  }

  /**
   * Throws `CalendarActionNotAllowed` without edit, `ParticipantNotAllowed` for a member who may
   * not take part, `PlaceLinkNotAvailable` for a place link they may not open, and `EventEndsBeforeStart`, `RepeatNotOnStart`, `BirthYearNotAllowed` and
   * `InvalidEvent` for fields the rules refuse.
   */
  execute(actor: Actor, request: NewEventRequest): ShownEvent {
    const { events, transactions, changes, members, timeZones, placeLinks, clock, reminders } =
      this.#writing;
    requireAllowed(mayMake(actor), "make");
    const shown = transactions.run(() => {
      const at = clock.now();
      const event: CalendarEvent = {
        id: randomUUID(),
        familyId: actor.familyId,
        ownerId: actor.memberId,
        private: request.private ?? false,
        title: request.title,
        description: request.description ?? "",
        place: request.place ?? "",
        placeLink: request.placeLink ?? null,
        category: request.category ?? "event",
        allDay: request.allDay,
        startLocal: request.startLocal,
        endLocal: request.endLocal,
        timeZone: request.allDay ? null : (request.timeZone ?? timeZones.family()),
        participantIds: [...new Set(request.participantIds ?? [])],
        repeat: request.repeat ?? null,
        birthYear: request.birthYear ?? null,
        createdAt: at,
        updatedAt: at,
      };
      validated(event);
      checkParticipants(members, event.participantIds);
      checkPlaceLink(placeLinks, actor, event.placeLink);
      const series = { event, changedOccurrences: [], exclusions: [] };
      events.save(series);
      reminders.syncEvent(actor.familyId, event.id);
      return shownAt(members, series, firstOccurrence(series));
    });
    changes.eventCreated(shown.event);
    return shown;
  }
}
