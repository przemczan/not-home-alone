import { describe, expect, it } from "vitest";
import { InvalidReminderChoice } from "./errors.ts";
import {
  dayChoice,
  defaultReminderSettings,
  isDefaultSettings,
  minuteOfTime,
  ownChoices,
  timeOfMinute,
  timedChoice,
  type ReminderChoice,
} from "./reminder-choices.ts";

describe("defaultReminderSettings", () => {
  it("is 1 hour before a timed event, 18:00 the day before an all-day one, 08:00 on a birthday", () => {
    expect(defaultReminderSettings).toEqual({
      timed: { minutesBefore: 60 },
      allDay: { daysBefore: 1, minute: 1080 },
      birthdays: { daysBefore: 0, minute: 480 },
    });
  });

  it("is told from changed settings", () => {
    expect(isDefaultSettings(defaultReminderSettings)).toBe(true);
    expect(isDefaultSettings({ ...defaultReminderSettings, timed: { minutesBefore: 30 } })).toBe(
      false,
    );
    expect(isDefaultSettings({ ...defaultReminderSettings, allDay: null })).toBe(false);
    expect(
      isDefaultSettings({ ...defaultReminderSettings, birthdays: { daysBefore: 1, minute: 480 } }),
    ).toBe(false);
  });
});

describe("timedChoice", () => {
  it.each([0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080])("takes %i minutes", (minutes) => {
    expect(timedChoice(minutes)).toEqual({ minutesBefore: minutes });
  });

  it.each([-5, 1, 45, 90, 10081, 1.5])("refuses %s minutes", (minutes) => {
    expect(() => timedChoice(minutes)).toThrow(InvalidReminderChoice);
  });
});

describe("dayChoice", () => {
  it("reads the time as minutes past midnight", () => {
    expect(dayChoice(1, "18:00")).toEqual({ daysBefore: 1, minute: 1080 });
    expect(dayChoice(0, "00:00")).toEqual({ daysBefore: 0, minute: 0 });
    expect(dayChoice(7, "23:59")).toEqual({ daysBefore: 7, minute: 1439 });
  });

  it.each([-1, 3, 6, 14])("refuses %i days before", (days) => {
    expect(() => dayChoice(days, "08:00")).toThrow(InvalidReminderChoice);
  });

  it.each(["24:00", "8:00", "08:60", "0800", "", "08:00:00"])("refuses the time %j", (time) => {
    expect(() => dayChoice(0, time)).toThrow(InvalidReminderChoice);
  });
});

describe("ownChoices", () => {
  it("takes none, which turns them off", () => {
    expect(ownChoices([])).toEqual([]);
  });

  it("takes up to 3, timed or on days", () => {
    const timed: ReminderChoice[] = [
      { minutesBefore: 0 },
      { minutesBefore: 60 },
      { minutesBefore: 10080 },
    ];
    expect(ownChoices(timed)).toEqual(timed);
    const days: ReminderChoice[] = [dayChoice(0, "08:00"), dayChoice(1, "18:00")];
    expect(ownChoices(days)).toEqual(days);
  });

  it("refuses more than 3", () => {
    expect(() =>
      ownChoices([
        { minutesBefore: 0 },
        { minutesBefore: 5 },
        { minutesBefore: 10 },
        { minutesBefore: 15 },
      ]),
    ).toThrow(InvalidReminderChoice);
  });

  it("refuses the same choice twice, but not the same days at another time", () => {
    expect(() => ownChoices([{ minutesBefore: 5 }, { minutesBefore: 5 }])).toThrow(
      InvalidReminderChoice,
    );
    expect(() => ownChoices([dayChoice(1, "18:00"), dayChoice(1, "18:00")])).toThrow(
      InvalidReminderChoice,
    );
    expect(ownChoices([dayChoice(1, "18:00"), dayChoice(1, "09:00")])).toHaveLength(2);
  });

  it("refuses a choice not offered", () => {
    expect(() => ownChoices([{ minutesBefore: 7 }])).toThrow(InvalidReminderChoice);
    expect(() => ownChoices([{ daysBefore: 3, minute: 0 }])).toThrow(InvalidReminderChoice);
    expect(() => ownChoices([{ daysBefore: 1, minute: 1440 }])).toThrow(InvalidReminderChoice);
    expect(() => ownChoices([{ daysBefore: 1, minute: -1 }])).toThrow(InvalidReminderChoice);
    expect(() => ownChoices([{ daysBefore: 1, minute: 1.5 }])).toThrow(InvalidReminderChoice);
  });
});

describe("timeOfMinute and minuteOfTime", () => {
  it("convert both ways", () => {
    expect(timeOfMinute(0)).toBe("00:00");
    expect(timeOfMinute(1080)).toBe("18:00");
    expect(timeOfMinute(1439)).toBe("23:59");
    expect(minuteOfTime("07:05")).toBe(425);
    expect(timeOfMinute(minuteOfTime("07:05"))).toBe("07:05");
  });
});
