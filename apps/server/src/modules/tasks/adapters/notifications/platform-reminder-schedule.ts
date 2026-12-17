import { TASKS_MODULE_KEY } from "@nothomealone/contracts";
import type { ModulePlatform } from "../../../../platform/modules/index.ts";
import { taskPath } from "../../domain/task-path.ts";
import type { ReminderSchedule, TaskReminder } from "../../ports/reminder-schedule.ts";

/** The notification type's name, `tasks.task-reminder` in full, as tasks.module.ts declares it. */
export const TASK_REMINDER = "task-reminder";

/**
 * Stores tasks' reminders through the platform's reminders port, on the connection the
 * repositories share, so inside the change's transaction. Each opens its task, with the task's
 * title and, for a timed task, its due time; `context` picks the body's date or time variant.
 */
export class PlatformReminderSchedule implements ReminderSchedule {
  readonly #platform: Pick<ModulePlatform, "reminders" | "database">;

  constructor(platform: Pick<ModulePlatform, "reminders" | "database">) {
    this.#platform = platform;
  }

  replace(taskId: string, reminders: readonly TaskReminder[]): void {
    this.#platform.reminders.replaceForItem(this.#platform.database.db, {
      moduleKey: TASKS_MODULE_KEY,
      itemId: taskId,
      reminders: reminders.map((reminder) => ({
        memberId: reminder.memberId,
        type: `${TASKS_MODULE_KEY}.${TASK_REMINDER}`,
        moment: reminder.moment,
        params:
          reminder.dueTime === null
            ? { taskTitle: reminder.taskTitle, context: "date" }
            : { taskTitle: reminder.taskTitle, context: "time", time: reminder.dueTime },
        link: taskPath(taskId),
      })),
    });
  }

  remove(taskId: string): void {
    this.#platform.reminders.removeForItem(this.#platform.database.db, {
      moduleKey: TASKS_MODULE_KEY,
      itemId: taskId,
    });
  }
}
