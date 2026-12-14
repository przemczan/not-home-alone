import type { Task } from "./task.ts";
import type { TaskReminderSetting } from "./task-reminder-setting.ts";
import { minuteOfDay, zonedTime } from "./zoned-time.ts";

const MINUTE = 60_000;

/** What of a task its reminder depends on. */
export type RemindedTask = Pick<Task, "assigneeId" | "status" | "dueDate" | "dueTime">;

/**
 * When the task's assignee is reminded of it, by their setting (docs/tasks/decisions/0012-reminders-as-built.md),
 * or null when they aren't: an "anyone" task, one not open or with no due date, or a moment not
 * after `now`, so an overdue task is never reminded again.
 *
 * - Only a due date: the setting's time on the due day, on the member's own wall clock.
 * - A due time: the due moment is read on the family's wall clock, as every due time is, and the
 *   reminder is that many real minutes before it, so "1 hour before" stays 60 minutes across a
 *   change of daylight saving.
 */
export function reminderMoment(
  task: RemindedTask,
  setting: TaskReminderSetting,
  memberZone: string,
  familyZone: string,
  now: Date,
): Date | null {
  if (task.assigneeId === null || task.status !== "open" || task.dueDate === null) return null;
  const moment =
    task.dueTime === null
      ? zonedTime(task.dueDate, setting.dayMinute, memberZone)
      : new Date(
          zonedTime(task.dueDate, minuteOfDay(task.dueTime), familyZone).getTime() -
            setting.minutesBefore * MINUTE,
        );
  return moment.getTime() > now.getTime() ? moment : null;
}
