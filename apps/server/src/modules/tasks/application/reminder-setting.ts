import { reminderSetting, type TaskReminderSetting } from "../domain/task-reminder-setting.ts";
import type { Clock } from "../ports/clock.ts";
import type { ReminderSettingRepository } from "../ports/reminder-setting-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import type { TaskReminders } from "./task-reminders.ts";

/** The member's own reminder setting for the tasks given to them; the defaults until they change it. */
export class GetReminderSetting {
  readonly #settings: ReminderSettingRepository;

  constructor(settings: ReminderSettingRepository) {
    this.#settings = settings;
  }

  execute(actor: Actor): TaskReminderSetting {
    return this.#settings.find(actor.familyId, actor.memberId);
  }
}

/** What saving a reminder setting is built with. */
export interface SetReminderSettingDependencies {
  readonly settings: ReminderSettingRepository;
  readonly reminders: TaskReminders;
  readonly transactions: TransactionRunner;
  readonly clock: Clock;
}

/**
 * Saves the member's own reminder setting and re-times the reminders of every open task given to
 * them, in one transaction (docs/tasks/decisions/0012-reminders-as-built.md). Any member who sees
 * tasks has one, so view is enough.
 */
export class SetReminderSetting {
  readonly #dependencies: SetReminderSettingDependencies;

  constructor(dependencies: SetReminderSettingDependencies) {
    this.#dependencies = dependencies;
  }

  /** Throws `InvalidReminderSetting` for a time that isn't `HH:MM` or minutes not among the choices. */
  execute(actor: Actor, dayTime: string, minutesBefore: number): TaskReminderSetting {
    const { settings, reminders, transactions, clock } = this.#dependencies;
    const setting = reminderSetting(dayTime, minutesBefore);
    transactions.run(() => {
      settings.save(actor.familyId, actor.memberId, setting, clock.now());
      reminders.syncMembers(actor.familyId, [actor.memberId]);
    });
    return setting;
  }
}
