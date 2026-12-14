import { CALENDAR_MODULE_KEY } from "@nothomealone/contracts";
import type { ModulePlatform } from "../../../../platform/modules/index.ts";
import type { NotificationParams } from "../../../../platform/notifications/notification-recipients.ts";
import type { CalendarReminder, ReminderSchedule } from "../../ports/reminder-schedule.ts";

/** The notification types' names, `calendar.<name>` in full, as calendar.module.ts declares them. */
export const EVENT_REMINDER = "event-reminder";
export const BIRTHDAY_REMINDER = "birthday-reminder";

/**
 * Stores the calendar's reminders through the platform's reminders port, on the connection the
 * repositories share, so inside the change's transaction. A Birthday event reminds as a birthday.
 * `context` picks the body's variant; `date` is the day's UTC midnight, which the texts format in
 * UTC, so the day shown is the reminder's own wherever it is read.
 */
export class PlatformReminderSchedule implements ReminderSchedule {
  readonly #platform: Pick<ModulePlatform, "reminders" | "database">;

  constructor(platform: Pick<ModulePlatform, "reminders" | "database">) {
    this.#platform = platform;
  }

  replace(
    itemId: string,
    reminders: readonly CalendarReminder[],
    memberIds?: readonly string[],
  ): void {
    this.#platform.reminders.replaceForItem(this.#platform.database.db, {
      moduleKey: CALENDAR_MODULE_KEY,
      itemId,
      ...(memberIds === undefined ? {} : { memberIds }),
      reminders: reminders.map(reminderEntryOf),
    });
  }

  remove(itemId: string, memberIds?: readonly string[]): void {
    this.#platform.reminders.removeForItem(this.#platform.database.db, {
      moduleKey: CALENDAR_MODULE_KEY,
      itemId,
      ...(memberIds === undefined ? {} : { memberIds }),
    });
  }
}

/** The reminder as the platform stores it. */
export function reminderEntryOf(reminder: CalendarReminder) {
  return {
    memberId: reminder.memberId,
    type: `${CALENDAR_MODULE_KEY}.${typeOf(reminder)}`,
    moment: reminder.moment,
    params: paramsOf(reminder),
    link: reminder.link,
  };
}

function typeOf(reminder: CalendarReminder): string {
  const { params } = reminder;
  return params.kind === "birthday" || params.birthday ? BIRTHDAY_REMINDER : EVENT_REMINDER;
}

function paramsOf({ params }: CalendarReminder): NotificationParams {
  const date = utcMidnightOf(params.date);
  if (params.kind === "birthday") {
    return params.age === null
      ? { context: "birthday", name: params.name, date }
      : { context: "birthdayAge", name: params.name, date, age: params.age };
  }
  if (params.birthday) return { context: "event", event: params.event, date };
  return params.time === null
    ? { context: "allDay", event: params.event, date }
    : { context: "timed", event: params.event, date, time: params.time };
}

function utcMidnightOf(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    throw new Error(`${date} isn't a YYYY-MM-DD day`);
  }
  return Date.UTC(year, month - 1, day);
}
