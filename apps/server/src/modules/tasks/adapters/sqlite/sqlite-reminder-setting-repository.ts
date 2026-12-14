import { and, eq } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import {
  defaultReminderSetting,
  isDefaultReminderSetting,
  type TaskReminderSetting,
} from "../../domain/task-reminder-setting.ts";
import type { ReminderSettingRepository } from "../../ports/reminder-setting-repository.ts";
import { taskReminderSettings } from "./schema.ts";

/** Each member's reminder setting, a row only while it differs from the defaults. */
export class SqliteReminderSettingRepository implements ReminderSettingRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  find(familyId: string, memberId: string): TaskReminderSetting {
    const row = this.#db
      .select({
        dayMinute: taskReminderSettings.dayMinute,
        minutesBefore: taskReminderSettings.minutesBefore,
      })
      .from(taskReminderSettings)
      .where(ofMember(familyId, memberId))
      .get();
    return row ?? defaultReminderSetting;
  }

  save(familyId: string, memberId: string, setting: TaskReminderSetting, at: Date): void {
    if (isDefaultReminderSetting(setting)) {
      deleteMemberReminderSetting(this.#db, familyId, memberId);
      return;
    }
    const values = {
      dayMinute: setting.dayMinute,
      minutesBefore: setting.minutesBefore,
      changedAt: at,
    };
    this.#db
      .insert(taskReminderSettings)
      .values({ familyId, memberId, ...values })
      .onConflictDoUpdate({
        target: [taskReminderSettings.familyId, taskReminderSettings.memberId],
        set: values,
      })
      .run();
  }
}

/** Deletes a removed member's reminder setting, through `db`, the removal's transaction. */
export function deleteMemberReminderSetting(db: Db, familyId: string, memberId: string): void {
  db.delete(taskReminderSettings).where(ofMember(familyId, memberId)).run();
}

/** Deletes every member's reminder setting, through `db`, the module's data deletion's transaction. */
export function deleteReminderSettings(db: Db, familyId: string): void {
  db.delete(taskReminderSettings).where(eq(taskReminderSettings.familyId, familyId)).run();
}

function ofMember(familyId: string, memberId: string) {
  return and(
    eq(taskReminderSettings.familyId, familyId),
    eq(taskReminderSettings.memberId, memberId),
  );
}
