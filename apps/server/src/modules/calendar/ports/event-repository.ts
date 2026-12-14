import type { EventSeries } from "../domain/event.ts";

/** The moments rows are looked for in: from inclusive, to exclusive. */
export interface StoredRangeQuery {
  readonly from: Date;
  readonly to: Date;
}

/**
 * The family's events, each with its changed occurrences, the keys of its occurrences deleted
 * alone and who takes part; every call names the family it reads or changes, and an id of another
 * family is never found. "Seen by" a member means shared, or their own private event.
 */
export interface EventRepository {
  /** The event or series with the id, never a changed occurrence's row. */
  find(familyId: string, eventId: string): EventSeries | undefined;
  /**
   * The events the member sees that may have an occurrence in the range, in no particular order:
   * a pre-filter by the stored range columns, so the caller works out which occurrences overlap.
   * A series whose changed occurrence was moved into the range is among them.
   */
  inRange(familyId: string, viewerId: string, range: StoredRangeQuery): EventSeries[];
  /**
   * The events the member sees that may still have an occurrence ending at or after `from`, in no
   * particular order: what their reminders are worked out of.
   */
  seenFrom(familyId: string, viewerId: string, from: Date): EventSeries[];
  /**
   * Saves the event as it is now, made or changed: its row, its changed occurrences (moved to it
   * from another series too), the keys deleted alone and who takes part, with the stored range
   * columns worked out again. A changed occurrence or a key it no longer holds is deleted.
   */
  save(series: EventSeries): void;
  /** Deletes the events with everything of theirs. */
  delete(familyId: string, eventIds: readonly string[]): void;
  /**
   * Whether the member sees the event now: it is of their family, and shared or their own. Asked
   * by notification delivery and the feed, which name the member but not the family.
   */
  visibleTo(eventId: string, memberId: string): boolean;
}
