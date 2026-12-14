import type { ReminderSettings } from "../domain/reminder-choices.ts";

/** Each member's default reminders, the defaults while they never changed them. */
export interface ReminderSettingsRepository {
  find(familyId: string, memberId: string): ReminderSettings;
  /** Saves the member's settings; saving the defaults keeps no row. */
  save(familyId: string, memberId: string, settings: ReminderSettings, at: Date): void;
}
