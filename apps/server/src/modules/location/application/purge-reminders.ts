import type { AppSessions } from "../ports/app-sessions.ts";
import type { Clock } from "../ports/clock.ts";
import type { LocationNotifications } from "../ports/location-notifications.ts";
import type { Families } from "../ports/position-repository.ts";
import type { ReminderPhoneRepository, ReminderRepository } from "../ports/reminder-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

/** How long a one-time reminder that came stays in the list (docs/location/reminders.md). */
export const CAME_KEPT_MS = 30 * DAY_MS;

/** How long a deleted reminder can still be restored, well past the few seconds Undo shows. */
export const DELETED_KEPT_MS = DAY_MS;

export interface PurgeRemindersDependencies {
  readonly families: Pick<Families, "ids">;
  readonly reminders: Pick<ReminderRepository, "remove">;
  readonly phones: Pick<ReminderPhoneRepository, "list" | "delete">;
  readonly appSessions: AppSessions;
  readonly notifications: Pick<LocationNotifications, "reminderDeleted">;
  readonly transactions: TransactionRunner;
  readonly clock: Clock;
}

/**
 * The hourly clean-up of reminders: removes for good those that came or were deleted long enough
 * ago, with their notifications, and forgets the phones whose session ended.
 */
export class PurgeReminders {
  readonly #dependencies: PurgeRemindersDependencies;

  constructor(dependencies: PurgeRemindersDependencies) {
    this.#dependencies = dependencies;
  }

  run(): void {
    const { families, reminders, notifications, transactions, clock } = this.#dependencies;
    const now = clock.now().getTime();
    for (const familyId of families.ids()) {
      const removedIds = transactions.run(() => {
        this.#forgetEndedPhones(familyId);
        return reminders.remove(familyId, {
          deleted: new Date(now - DELETED_KEPT_MS),
          came: new Date(now - CAME_KEPT_MS),
        });
      });
      for (const reminderId of removedIds) notifications.reminderDeleted(reminderId);
    }
  }

  #forgetEndedPhones(familyId: string): void {
    const { phones, appSessions } = this.#dependencies;
    const ended = phones
      .list(familyId)
      .filter((phone) => !appSessions.liveOf(phone.memberId).includes(phone.sessionId));
    phones.delete(
      familyId,
      ended.map((phone) => phone.sessionId),
    );
  }
}
