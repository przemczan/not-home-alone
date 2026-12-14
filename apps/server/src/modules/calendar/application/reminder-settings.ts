import type { ReminderSettings } from "../domain/reminder-choices.ts";
import type { Clock } from "../ports/clock.ts";
import type { ReminderSettingsRepository } from "../ports/reminder-settings-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import type { CalendarReminders } from "./calendar-reminders.ts";

/** The caller's default calendar reminders. */
export class GetReminderSettings {
  readonly #settings: ReminderSettingsRepository;

  constructor(settings: ReminderSettingsRepository) {
    this.#settings = settings;
  }

  execute(actor: Actor): ReminderSettings {
    return this.#settings.find(actor.familyId, actor.memberId);
  }
}

export interface SetReminderSettingsDependencies {
  readonly settings: ReminderSettingsRepository;
  readonly reminders: CalendarReminders;
  readonly transactions: TransactionRunner;
  readonly clock: Clock;
}

/**
 * Changes the caller's default calendar reminders, each already one of the offered choices, and
 * re-times their reminders of every event and birthday in the same transaction.
 */
export class SetReminderSettings {
  readonly #dependencies: SetReminderSettingsDependencies;

  constructor(dependencies: SetReminderSettingsDependencies) {
    this.#dependencies = dependencies;
  }

  execute(actor: Actor, settings: ReminderSettings): ReminderSettings {
    const { settings: repository, reminders, transactions, clock } = this.#dependencies;
    return transactions.run(() => {
      repository.save(actor.familyId, actor.memberId, settings, clock.now());
      reminders.syncMember(actor.familyId, actor.memberId);
      return repository.find(actor.familyId, actor.memberId);
    });
  }
}
