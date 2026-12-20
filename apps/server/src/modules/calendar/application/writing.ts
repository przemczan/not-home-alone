import type { Clock } from "../ports/clock.ts";
import type { CommentNotifications } from "../ports/comment-notifications.ts";
import type { CommentRepository } from "../ports/comment-repository.ts";
import type { EventChanges } from "../ports/event-changes.ts";
import type { EventRepository } from "../ports/event-repository.ts";
import type { Members } from "../ports/members.ts";
import type { PlaceLinks } from "../ports/place-links.ts";
import type { TimeZones } from "../ports/time-zones.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { CalendarReminders } from "./calendar-reminders.ts";

/** What a service that changes events works with. */
export interface CalendarWriting {
  readonly events: EventRepository;
  readonly transactions: TransactionRunner;
  readonly changes: EventChanges;
  readonly members: Members;
  readonly timeZones: TimeZones;
  /** Whether a place link newly set opens for the saver. */
  readonly placeLinks: PlaceLinks;
  readonly clock: Clock;
  /** Re-times the members' reminders of an event in the change's transaction. */
  readonly reminders: CalendarReminders;
  readonly comments: CommentRepository;
  /** Sends mentions' notifications, and takes back those of comments that went with their row. */
  readonly commentNotifications: CommentNotifications;
}
