import { describe, expect, it } from "vitest";
import { effectiveReminders, type RemindingOccurrence } from "./effective-reminders.ts";
import { defaultReminderSettings, type ReminderSettings } from "./reminder-choices.ts";

const timed: RemindingOccurrence = {
  allDay: false,
  category: "event",
  participantIds: ["me"],
};
const allDay: RemindingOccurrence = { ...timed, allDay: true };
const birthday: RemindingOccurrence = { ...allDay, category: "birthday", participantIds: [] };

function remind(
  occurrence: RemindingOccurrence,
  own?: Parameters<typeof effectiveReminders>[2],
  settings: ReminderSettings = defaultReminderSettings,
) {
  return effectiveReminders(occurrence, "me", own, settings);
}

describe("effectiveReminders", () => {
  it("is the default for a timed event the member takes part in", () => {
    expect(remind(timed)).toEqual({ source: "default", choices: [{ minutesBefore: 60 }] });
  });

  it("is the default for an all-day event the member takes part in", () => {
    expect(remind(allDay)).toEqual({
      source: "default",
      choices: [{ daysBefore: 1, minute: 1080 }],
    });
  });

  it("is none for a member who doesn't take part and has no own reminders", () => {
    expect(remind({ ...timed, participantIds: ["someone"] })).toEqual({
      source: "none",
      choices: [],
    });
  });

  it("is none when the default of the kind is None", () => {
    const settings = { ...defaultReminderSettings, timed: null, allDay: null };
    expect(remind(timed, undefined, settings)).toEqual({ source: "none", choices: [] });
    expect(remind(allDay, undefined, settings)).toEqual({ source: "none", choices: [] });
  });

  it("gives every viewer of a Birthday event their birthday default", () => {
    expect(remind(birthday)).toEqual({
      source: "birthday",
      choices: [{ daysBefore: 0, minute: 480 }],
    });
    const settings = { ...defaultReminderSettings, birthdays: null };
    expect(remind(birthday, undefined, settings)).toEqual({ source: "none", choices: [] });
  });

  it("uses the own choices of the member, even one who doesn't take part", () => {
    const outsider = { ...timed, participantIds: [] };
    expect(remind(outsider, [{ minutesBefore: 5 }, { minutesBefore: 0 }])).toEqual({
      source: "own",
      choices: [{ minutesBefore: 5 }, { minutesBefore: 0 }],
    });
  });

  it("is off, not the default, when the member's own list is empty", () => {
    expect(remind(timed, [])).toEqual({ source: "own", choices: [] });
    expect(remind(birthday, [])).toEqual({ source: "own", choices: [] });
  });

  it("ignores own choices of the other kind than the occurrence", () => {
    expect(remind(allDay, [{ minutesBefore: 30 }])).toEqual({
      source: "default",
      choices: [{ daysBefore: 1, minute: 1080 }],
    });
    expect(remind(timed, [{ daysBefore: 0, minute: 0 }])).toEqual({
      source: "default",
      choices: [{ minutesBefore: 60 }],
    });
  });

  it("keeps the own choices that fit when some don't", () => {
    expect(remind(allDay, [{ minutesBefore: 30 }, { daysBefore: 2, minute: 540 }])).toEqual({
      source: "own",
      choices: [{ daysBefore: 2, minute: 540 }],
    });
  });

  it("is none when the own choices don't fit and the default of the kind is None", () => {
    const settings = { ...defaultReminderSettings, allDay: null };
    expect(remind(allDay, [{ minutesBefore: 30 }], settings)).toEqual({
      source: "none",
      choices: [],
    });
  });
});
