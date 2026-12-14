import { describe, expect, it } from "vitest";
import { reminderMoment, type RemindedTask } from "./reminder-moment.ts";
import { defaultReminderSetting, type TaskReminderSetting } from "./task-reminder-setting.ts";

const now = new Date("2027-01-10T12:00:00Z");
const dateOnly: RemindedTask = {
  assigneeId: "member-1",
  status: "open",
  dueDate: "2027-01-15",
  dueTime: null,
};
const timed: RemindedTask = { ...dateOnly, dueTime: "18:00" };

function moment(
  task: RemindedTask,
  options: {
    setting?: TaskReminderSetting;
    memberZone?: string;
    familyZone?: string;
    at?: Date;
  } = {},
): string | null {
  return (
    reminderMoment(
      task,
      options.setting ?? defaultReminderSetting,
      options.memberZone ?? "UTC",
      options.familyZone ?? "UTC",
      options.at ?? now,
    )?.toISOString() ?? null
  );
}

describe("the moment a task reminds its assignee", () => {
  it("is 08:00 on the due day for a task with only a date, by default", () => {
    expect(moment(dateOnly)).toBe("2027-01-15T08:00:00.000Z");
  });

  it("is the member's chosen time on the due day", () => {
    expect(moment(dateOnly, { setting: { dayMinute: 7 * 60 + 30, minutesBefore: 60 } })).toBe(
      "2027-01-15T07:30:00.000Z",
    );
  });

  it("is 60 minutes before a timed task's due moment, by default", () => {
    expect(moment(timed)).toBe("2027-01-15T17:00:00.000Z");
  });

  it("is the chosen minutes before a timed task's due moment", () => {
    expect(moment(timed, { setting: { dayMinute: 8 * 60, minutesBefore: 1440 } })).toBe(
      "2027-01-14T18:00:00.000Z",
    );
  });

  it("reads a date-only task's time in the member's zone, and a due time in the family's", () => {
    const zones = { memberZone: "America/New_York", familyZone: "Europe/Warsaw" };
    expect(moment(dateOnly, zones)).toBe("2027-01-15T13:00:00.000Z");
    expect(moment(timed, zones)).toBe("2027-01-15T16:00:00.000Z");
  });

  it("keeps 1 hour before as 60 real minutes across a daylight-saving change", () => {
    const task: RemindedTask = { ...timed, dueDate: "2027-03-28", dueTime: "03:30" };
    // 03:30 in summer time is 01:30 UTC; the clock went from 02:00 to 03:00 meanwhile.
    expect(moment(task, { familyZone: "Europe/Warsaw" })).toBe("2027-03-28T00:30:00.000Z");
  });

  it("moves a date-only reminder in a spring gap to after it, and takes the earlier repeated time", () => {
    const setting = { dayMinute: 2 * 60 + 30, minutesBefore: 60 };
    const zone = { memberZone: "Europe/Warsaw", setting };
    expect(moment({ ...dateOnly, dueDate: "2027-03-28" }, zone)).toBe("2027-03-28T01:30:00.000Z");
    expect(moment({ ...dateOnly, dueDate: "2027-10-31" }, zone)).toBe("2027-10-31T00:30:00.000Z");
  });

  it("is none once the moment has passed, so an overdue task isn't reminded again", () => {
    expect(moment(dateOnly, { at: new Date("2027-01-15T08:00:00Z") })).toBeNull();
    expect(moment(dateOnly, { at: new Date("2027-01-16T00:00:00Z") })).toBeNull();
    expect(moment(dateOnly, { at: new Date("2027-01-15T07:59:00Z") })).toBe(
      "2027-01-15T08:00:00.000Z",
    );
  });

  it.each([
    ["an anyone task", { ...dateOnly, assigneeId: null }],
    ["a task with no due date", { ...dateOnly, dueDate: null }],
    ["a done task", { ...dateOnly, status: "done" as const }],
    ["a task waiting for approval", { ...dateOnly, status: "waiting-for-approval" as const }],
  ])("is none for %s", (_name, task) => {
    expect(moment(task)).toBeNull();
  });
});
