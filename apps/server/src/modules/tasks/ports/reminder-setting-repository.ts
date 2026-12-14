import type { TaskReminderSetting } from "../domain/task-reminder-setting.ts";

/** Each member's task reminder setting, read and written inside the caller's transaction. */
export interface ReminderSettingRepository {
  /** The member's setting; the defaults when they never changed it. */
  find(familyId: string, memberId: string): TaskReminderSetting;
  /** Saves the member's setting; the defaults keep no row. */
  save(familyId: string, memberId: string, setting: TaskReminderSetting, at: Date): void;
}
