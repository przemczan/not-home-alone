import { and, eq } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import {
  defaultReminderSettings,
  isDefaultSettings,
  type DayReminderChoice,
  type ReminderSettings,
} from "../../domain/reminder-choices.ts";
import type { ReminderSettingsRepository } from "../../ports/reminder-settings-repository.ts";
import { calendarReminderSettings } from "./schema.ts";

/** Each member's default reminders, a row only while they differ from the defaults. */
export class SqliteReminderSettingsRepository implements ReminderSettingsRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  find(familyId: string, memberId: string): ReminderSettings {
    const row = this.#db
      .select()
      .from(calendarReminderSettings)
      .where(ofMember(familyId, memberId))
      .get();
    if (row === undefined) return defaultReminderSettings;
    return {
      timed: row.timedMinutesBefore === null ? null : { minutesBefore: row.timedMinutesBefore },
      allDay: dayChoiceOf(row.allDayDaysBefore, row.allDayMinute),
      birthdays: dayChoiceOf(row.birthdayDaysBefore, row.birthdayMinute),
    };
  }

  save(familyId: string, memberId: string, settings: ReminderSettings, at: Date): void {
    if (isDefaultSettings(settings)) {
      deleteMemberReminderSettings(this.#db, familyId, memberId);
      return;
    }
    const values = {
      timedMinutesBefore: settings.timed?.minutesBefore ?? null,
      allDayDaysBefore: settings.allDay?.daysBefore ?? null,
      allDayMinute: (settings.allDay ?? defaultDay(defaultReminderSettings.allDay)).minute,
      birthdayDaysBefore: settings.birthdays?.daysBefore ?? null,
      birthdayMinute: (settings.birthdays ?? defaultDay(defaultReminderSettings.birthdays)).minute,
      changedAt: at,
    };
    this.#db
      .insert(calendarReminderSettings)
      .values({ familyId, memberId, ...values })
      .onConflictDoUpdate({
        target: [calendarReminderSettings.familyId, calendarReminderSettings.memberId],
        set: values,
      })
      .run();
  }
}

/** Deletes a removed member's settings, through `db`, the removal's transaction. */
export function deleteMemberReminderSettings(db: Db, familyId: string, memberId: string): void {
  db.delete(calendarReminderSettings).where(ofMember(familyId, memberId)).run();
}

function dayChoiceOf(daysBefore: number | null, minute: number): DayReminderChoice | null {
  return daysBefore === null ? null : { daysBefore, minute };
}

function defaultDay(choice: DayReminderChoice | null): DayReminderChoice {
  if (choice === null) throw new Error("The default day reminders are never None");
  return choice;
}

function ofMember(familyId: string, memberId: string) {
  return and(
    eq(calendarReminderSettings.familyId, familyId),
    eq(calendarReminderSettings.memberId, memberId),
  );
}
