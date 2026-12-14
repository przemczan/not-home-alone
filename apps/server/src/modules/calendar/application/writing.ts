import type { Clock } from "../ports/clock.ts";
import type { EventChanges } from "../ports/event-changes.ts";
import type { EventRepository } from "../ports/event-repository.ts";
import type { Members } from "../ports/members.ts";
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
  readonly clock: Clock;
  /** Re-times the members' reminders of an event in the change's transaction. */
  readonly reminders: CalendarReminders;
}
