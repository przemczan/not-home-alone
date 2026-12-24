import {
  calendarCommentAddedEvent,
  calendarCommentDeletedEvent,
  calendarEventChangedEvent,
  calendarEventCreatedEvent,
  calendarEventDeletedEvent,
  calendarEventShownEvent,
  type CalendarLiveEvent,
} from "@nothomealone/contracts";
import type { LiveEvents, PublishOptions } from "../../../../platform/live-updates/live-events.ts";
import type { EventAccess } from "../../domain/event-permissions.ts";
import type { ChangedEvent, EventChanges } from "../../ports/event-changes.ts";

/** Everyone with view on the calendar, who all see a shared event. */
const everyoneWithView: PublishOptions = { audience: { kind: "module" } };

/** Sends the calendar's changes to open screens as its live events: a private event's to its owner alone. */
export class LiveCalendarChanges implements EventChanges {
  readonly #events: LiveEvents<CalendarLiveEvent>;

  constructor(events: LiveEvents<CalendarLiveEvent>) {
    this.#events = events;
  }

  eventCreated(event: ChangedEvent): void {
    this.#events.publish(
      { type: calendarEventCreatedEvent.type, eventId: event.id },
      audienceOf(event),
    );
  }

  eventChanged(event: ChangedEvent): void {
    this.#events.publish(
      { type: calendarEventChangedEvent.type, eventId: event.id },
      audienceOf(event),
    );
  }

  eventDeleted(event: ChangedEvent): void {
    this.#events.publish(
      { type: calendarEventDeletedEvent.type, eventId: event.id },
      audienceOf(event),
    );
  }

  eventShown(event: ChangedEvent): void {
    this.#events.publish(
      { type: calendarEventShownEvent.type, eventId: event.id },
      everyoneWithView,
    );
  }

  commentAdded(event: ChangedEvent, commentId: string): void {
    this.#events.publish(
      { type: calendarCommentAddedEvent.type, eventId: event.id, commentId },
      audienceOf(event),
    );
  }

  commentDeleted(event: ChangedEvent, commentId: string): void {
    this.#events.publish(
      { type: calendarCommentDeletedEvent.type, eventId: event.id, commentId },
      audienceOf(event),
    );
  }
}

/**
 * Only its owner sees a private event or outside calendar, so only they hear of it; a shared one
 * reaches everyone.
 */
export function audienceOf(event: EventAccess): PublishOptions {
  if (!event.private) return everyoneWithView;
  return { audience: { kind: "members", memberIds: [event.ownerId] } };
}
