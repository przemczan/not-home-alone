import { splitSeries, type CalendarEvent } from "../domain/event.ts";
import { mayDelete } from "../domain/event-permissions.ts";
import { hasOccurrencesLeft } from "../domain/recurrence.ts";
import type { Actor } from "./actor.ts";
import { requiredOccurrence } from "./shown-event.ts";
import { requireAllowed, visibleEvent } from "./visible-event.ts";
import type { CalendarWriting } from "./writing.ts";

/**
 * What a change or a delete of a repeating event takes: `this` occurrence alone, `following`, it
 * and the ones after it, or the whole `series`. An event that doesn't repeat ignores it.
 */
export type EventScope = "this" | "following" | "series";

/**
 * Deletes an event, one occurrence, the ones from an occurrence on, or the whole series. Its owner,
 * a Parent or an admin may, with edit (docs/calendar/decisions/0006-edit-and-delete.md).
 */
export class DeleteEvent {
  readonly #writing: CalendarWriting;

  constructor(writing: CalendarWriting) {
    this.#writing = writing;
  }

  /**
   * Throws `CalendarEventNotFound` for an event the actor doesn't see, `CalendarActionNotAllowed`
   * for one they may not delete, `InvalidEvent` for `this` or `following` without an occurrence
   * and `OccurrenceNotFound` for a key that isn't one.
   */
  execute(actor: Actor, eventId: string, scope: EventScope = "series", key?: string): void {
    const { transactions, changes, reminders, commentNotifications } = this.#writing;
    const deleted = transactions.run((): Deletion => {
      const left = this.#delete(actor, eventId, scope, key);
      // Re-timed from what is left, or removed with the series, own reminders going by cascade.
      reminders.syncEvent(actor.familyId, eventId);
      return left;
    });
    changes.eventDeleted(deleted.event);
    commentNotifications.commentsDeleted(deleted.commentIds);
  }

  #delete(actor: Actor, eventId: string, scope: EventScope, key: string | undefined): Deletion {
    const { events, clock } = this.#writing;
    const series = visibleEvent(events, actor, eventId);
    const { event } = series;
    requireAllowed(mayDelete(actor, event), "delete");
    if (event.repeat === null || scope === "series") {
      return { event, commentIds: events.delete(actor.familyId, [event.id]) };
    }
    const occurrence = requiredOccurrence(series, key);
    if (scope === "this") {
      const left = {
        event,
        changedOccurrences: series.changedOccurrences.filter(
          (changed) => changed.originalStart !== occurrence,
        ),
        exclusions: [...series.exclusions, occurrence],
      };
      // A series whose every occurrence was deleted alone is gone, not kept empty.
      const commentIds = hasOccurrencesLeft(left)
        ? events.save(left)
        : events.delete(actor.familyId, [event.id]);
      return { event, commentIds };
    }
    if (occurrence === event.startLocal) {
      return { event, commentIds: events.delete(actor.familyId, [event.id]) };
    }
    // The series ends the day before, or after the occurrences before it.
    const ended = {
      event: {
        ...event,
        repeat: splitSeries(series, occurrence, {}).ended,
        updatedAt: clock.now(),
      },
      changedOccurrences: series.changedOccurrences.filter(
        (changed) => changed.originalStart < occurrence,
      ),
      exclusions: series.exclusions.filter((excluded) => excluded < occurrence),
    };
    const commentIds = hasOccurrencesLeft(ended)
      ? events.save(ended)
      : events.delete(actor.familyId, [event.id]);
    return { event: ended.event, commentIds };
  }
}

/** What a delete did, for the live events and the notifications once it commits. */
interface Deletion {
  /** The event as it is left, or as it was when it is gone. */
  readonly event: CalendarEvent;
  /** The comments that went with the rows deleted, whose mentions are taken back. */
  readonly commentIds: readonly string[];
}
