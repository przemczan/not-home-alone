import type { EventComment } from "../domain/comment.ts";
import type { CommentRepository } from "../ports/comment-repository.ts";
import type { EventRepository } from "../ports/event-repository.ts";
import type { Actor } from "./actor.ts";
import { commentedOccurrence } from "./commented-occurrence.ts";
import { visibleEvent } from "./visible-event.ts";

/** The comments an occurrence shows, oldest first, all at once (docs/calendar/spec.md, Comments). */
export class ListComments {
  readonly #events: EventRepository;
  readonly #comments: CommentRepository;

  constructor(events: EventRepository, comments: CommentRepository) {
    this.#events = events;
    this.#comments = comments;
  }

  /**
   * Throws `CalendarEventNotFound` for an event that isn't the family's or is another member's
   * private one, `OccurrenceNotFound` for a key off its schedule or deleted.
   */
  execute(actor: Actor, eventId: string, key?: string): EventComment[] {
    const series = visibleEvent(this.#events, actor, eventId);
    return this.#comments.listComments(
      actor.familyId,
      series.event.id,
      commentedOccurrence(series, key),
    );
  }
}
