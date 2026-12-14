import { InvalidReminderSetting } from "./errors.ts";
import { minuteOfDay } from "./zoned-time.ts";

/** The minutes before a timed task's due moment a member may choose (docs/tasks/decisions/0012-reminders-as-built.md). */
export const minutesBeforeChoices: readonly number[] = [0, 5, 10, 15, 30, 60, 120, 180, 1440];

const DAY_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * A member's one reminder setting for the tasks given to them: when a task with only a due date
 * reminds on its due day, and how long before its due moment a timed task reminds.
 */
export interface TaskReminderSetting {
  /** Minutes since midnight on the due day, in the member's own time zone: 0 to 1439. */
  readonly dayMinute: number;
  /** One of {@link minutesBeforeChoices}. */
  readonly minutesBefore: number;
}

/** What a member who never changed the setting has: 08:00 on the due day, and 1 hour before. */
export const defaultReminderSetting: TaskReminderSetting = { dayMinute: 8 * 60, minutesBefore: 60 };

/** The setting as asked, `HH:MM` and minutes; throws `InvalidReminderSetting` for one the rules refuse. */
export function reminderSetting(dayTime: string, minutesBefore: number): TaskReminderSetting {
  if (!DAY_TIME.test(dayTime)) {
    throw new InvalidReminderSetting("The reminder time must be HH:MM, 00:00 to 23:59.");
  }
  if (!minutesBeforeChoices.includes(minutesBefore)) {
    throw new InvalidReminderSetting(
      `The minutes before must be one of ${minutesBeforeChoices.join(", ")}.`,
    );
  }
  return { dayMinute: minuteOfDay(dayTime), minutesBefore };
}

/** The setting's day time as `HH:MM`. */
export function dayTimeOf(setting: TaskReminderSetting): string {
  const hours = Math.floor(setting.dayMinute / 60);
  const minutes = setting.dayMinute % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function isDefaultReminderSetting(setting: TaskReminderSetting): boolean {
  return (
    setting.dayMinute === defaultReminderSetting.dayMinute &&
    setting.minutesBefore === defaultReminderSetting.minutesBefore
  );
}
