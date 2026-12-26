import { EventAlreadyShared } from "../domain/errors.ts";
import { mayShare } from "../domain/event-permissions.ts";
import type { Actor } from "./actor.ts";
import { firstOccurrence, shownAt, type ShownEvent } from "./shown-event.ts";
import { requireAllowed, visibleEvent } from "./visible-event.ts";
import type { CalendarWriting } from "./writing.ts";

/**
 * Shares the owner's private event with everyone who sees the calendar, its changed occurrences
 * with it; it is never made private again (docs/calendar/decisions/0006-edit-and-delete.md).
 */
export class ShareEvent {
  readonly #writing: CalendarWriting;

  constructor(writing: CalendarWriting) {
    this.#writing = writing;
  }

  /**
   * Throws `CalendarEventNotFound` for an event the actor doesn't see, `CalendarActionNotAllowed`
   * unless it is theirs, with edit, and `EventAlreadyShared` for a shared one.
   */
  execute(actor: Actor, eventId: string): ShownEvent {
    const { events, transactions, changes, members, clock, reminders } = this.#writing;
    const shown = transactions.run(() => {
      const series = visibleEvent(events, actor, eventId);
      requireAllowed(mayShare(actor, series.event), "share");
      if (!series.event.private) throw new EventAlreadyShared();
      const shared = {
        ...series,
        event: { ...series.event, private: false, updatedAt: clock.now() },
      };
      events.save(shared);
      reminders.syncEvent(actor.familyId, eventId);
      changes.eventShown(shared.event);
      return shownAt(members, shared, firstOccurrence(shared));
    });
    return shown;
  }
}
