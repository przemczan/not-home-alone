import type { CalendarEvent } from "../domain/event.ts";

/** What a change's audience depends on: whose event it is and whether only they see it. */
export type ChangedEvent = Pick<CalendarEvent, "id" | "ownerId" | "private">;

/**
 * Tells open screens what changed, by ids only, so they fetch what they show again: a private
 * event's changes reach its owner alone. Called in the change's transaction or after it, sent
 * once it commits.
 */
export interface EventChanges {
  eventCreated(event: ChangedEvent): void;
  /** The event, one of its occurrences or its series changed. */
  eventChanged(event: ChangedEvent): void;
  /** The event was deleted, or one or more of its occurrences. */
  eventDeleted(event: ChangedEvent): void;
  /** A private event was shared, so everyone who sees the calendar sees it now. */
  eventShown(event: ChangedEvent): void;
  /** A comment was added to the event or one of its changed occurrences. */
  commentAdded(event: ChangedEvent, commentId: string): void;
  /** A comment was deleted from the event or one of its changed occurrences. */
  commentDeleted(event: ChangedEvent, commentId: string): void;
}
