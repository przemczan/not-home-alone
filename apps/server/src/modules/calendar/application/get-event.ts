import type { EventRepository } from "../ports/event-repository.ts";
import type { Members } from "../ports/members.ts";
import type { Viewer } from "./actor.ts";
import { occurrenceToShow, shownAt, type ShownEvent } from "./shown-event.ts";
import { visibleEvent } from "./visible-event.ts";

/** An event at one occurrence, its first when none is named. */
export class GetEvent {
  readonly #events: EventRepository;
  readonly #members: Pick<Members, "namesOf">;

  constructor(events: EventRepository, members: Pick<Members, "namesOf">) {
    this.#events = events;
    this.#members = members;
  }

  /**
   * Throws `CalendarEventNotFound` for an event that isn't the family's or is another member's
   * private one, `OccurrenceNotFound` for a key off its schedule or deleted.
   */
  execute(viewer: Viewer, eventId: string, key?: string): ShownEvent {
    const series = visibleEvent(this.#events, viewer, eventId);
    return shownAt(this.#members, series, occurrenceToShow(series, key));
  }
}
