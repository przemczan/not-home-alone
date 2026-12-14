import { describe, expect, it } from "vitest";
import { InvalidReminderSetting } from "./errors.ts";
import {
  dayTimeOf,
  defaultReminderSetting,
  isDefaultReminderSetting,
  reminderSetting,
} from "./task-reminder-setting.ts";

describe("a task reminder setting", () => {
  it("is 08:00 and 60 minutes by default", () => {
    expect(dayTimeOf(defaultReminderSetting)).toBe("08:00");
    expect(defaultReminderSetting.minutesBefore).toBe(60);
  });

  it("reads a time and minutes among the choices", () => {
    const setting = reminderSetting("07:30", 15);
    expect(setting).toEqual({ dayMinute: 450, minutesBefore: 15 });
    expect(dayTimeOf(setting)).toBe("07:30");
    expect(isDefaultReminderSetting(setting)).toBe(false);
    expect(isDefaultReminderSetting(reminderSetting("08:00", 60))).toBe(true);
  });

  it.each(["24:00", "7:30", "07:60", ""])("refuses the time %j", (time) => {
    expect(() => reminderSetting(time, 60)).toThrow(InvalidReminderSetting);
  });

  it.each([1, 45, 90, -5, 2880])("refuses %i minutes before", (minutes) => {
    expect(() => reminderSetting("08:00", minutes)).toThrow(InvalidReminderSetting);
  });
});
