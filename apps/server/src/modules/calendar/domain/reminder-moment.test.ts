import { describe, expect, it, vi } from "vitest";
import { effectiveReminders, type RemindingOccurrence } from "./effective-reminders.ts";
import type { CalendarEvent, ChangedOccurrence, EventSeries, Repeat } from "./event.ts";
import { occurrenceAt } from "./recurrence.ts";
import {
  defaultReminderSettings,
  type DayReminderChoice,
  type ReminderChoice,
} from "./reminder-choices.ts";
import {
  momentOf,
  nextBirthdayReminder,
  nextEventReminder,
  type NextReminder,
} from "./reminder-moment.ts";

function event(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: "event-1",
    familyId: "family-1",
    ownerId: "owner-1",
    private: false,
    title: "Swimming",
    description: "",
    place: "",
    placeLink: null,
    category: "sport",
    allDay: false,
    startLocal: "2026-03-02T17:00",
    endLocal: "2026-03-02T18:00",
    timeZone: "Europe/Warsaw",
    participantIds: [],
    repeat: null,
    birthYear: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...overrides,
  };
}

function series(
  overrides: Partial<CalendarEvent> = {},
  extra: Partial<Omit<EventSeries, "event">> = {},
): EventSeries {
  return { event: event(overrides), changedOccurrences: [], exclusions: [], ...extra };
}

const weeklyOnMonday: Repeat = {
  unit: "week",
  interval: 1,
  weekdays: [1],
  ends: { kind: "never" },
};

const timedOn = (startLocal: string) => ({
  allDay: false,
  startLocal,
  timeZone: "Europe/Warsaw",
});
const allDayOn = (startLocal: string) => ({ allDay: true, startLocal, timeZone: null });

function iso(reminder: NextReminder<unknown> | undefined): string | undefined {
  return reminder?.moment.toISOString();
}

describe("momentOf a timed choice", () => {
  const oneHour: ReminderChoice = { minutesBefore: 60 };

  it("is real minutes before the start, in UTC", () => {
    expect(momentOf(timedOn("2026-01-15T10:00"), oneHour, "UTC").toISOString()).toBe(
      "2026-01-15T08:00:00.000Z",
    );
  });

  it("is the same whatever the member's zone", () => {
    expect(momentOf(timedOn("2026-01-15T10:00"), oneHour, "America/New_York").toISOString()).toBe(
      "2026-01-15T08:00:00.000Z",
    );
  });

  it("keeps 1 hour before as 60 real minutes when the clocks go forward", () => {
    // 03:30 summer time is 01:30 UTC; 01:30 winter time, an hour before, is 00:30 UTC.
    expect(momentOf(timedOn("2026-03-29T03:30"), oneHour, "UTC").toISOString()).toBe(
      "2026-03-29T00:30:00.000Z",
    );
  });

  it("keeps 1 hour before as 60 real minutes when the clocks go back", () => {
    // 03:30 winter time is 02:30 UTC, so an hour before is 01:30 UTC: 02:30 on the repeated hour.
    expect(momentOf(timedOn("2026-10-25T03:30"), oneHour, "UTC").toISOString()).toBe(
      "2026-10-25T01:30:00.000Z",
    );
  });

  it("is at the start for 0 minutes", () => {
    expect(momentOf(timedOn("2026-10-25T03:30"), { minutesBefore: 0 }, "UTC").toISOString()).toBe(
      "2026-10-25T02:30:00.000Z",
    );
  });

  it("is a week before for 10080 minutes", () => {
    expect(
      momentOf(timedOn("2026-03-30T10:00"), { minutesBefore: 10080 }, "UTC").toISOString(),
    ).toBe("2026-03-23T08:00:00.000Z");
  });

  it("refuses a timed choice for an all-day occurrence", () => {
    expect(() => momentOf(allDayOn("2026-03-30"), oneHour, "UTC")).toThrow("all-day");
  });
});

describe("momentOf a day choice", () => {
  const dayBefore18: DayReminderChoice = { daysBefore: 1, minute: 18 * 60 };

  it("is 18:00 on the member's wall clock the day before an all-day event", () => {
    // The event is on Warsaw's calendar, the member is in New York: 18:00 on the 9th there.
    expect(momentOf(allDayOn("2026-06-10"), dayBefore18, "America/New_York").toISOString()).toBe(
      "2026-06-09T22:00:00.000Z",
    );
    expect(momentOf(allDayOn("2026-06-10"), dayBefore18, "Europe/Warsaw").toISOString()).toBe(
      "2026-06-09T16:00:00.000Z",
    );
  });

  it("counts days back across a month's start", () => {
    expect(
      momentOf(allDayOn("2026-03-01"), { daysBefore: 7, minute: 0 }, "UTC").toISOString(),
    ).toBe("2026-02-22T00:00:00.000Z");
  });

  it("is on the day itself for 0 days before", () => {
    expect(
      momentOf(allDayOn("2026-03-01"), { daysBefore: 0, minute: 8 * 60 }, "UTC").toISOString(),
    ).toBe("2026-03-01T08:00:00.000Z");
  });

  it("is read from the start's day for a timed occurrence too", () => {
    expect(momentOf(timedOn("2026-06-10T23:30"), dayBefore18, "UTC").toISOString()).toBe(
      "2026-06-09T18:00:00.000Z",
    );
  });

  it("moves a time the clocks skip on by the gap", () => {
    // 02:30 on 8 March 2026 doesn't exist in New York: the clocks go from 02:00 to 03:00.
    expect(
      momentOf(
        allDayOn("2026-03-08"),
        { daysBefore: 0, minute: 150 },
        "America/New_York",
      ).toISOString(),
    ).toBe("2026-03-08T07:30:00.000Z");
  });

  it("takes the first of a repeated time", () => {
    // 01:30 on 1 November 2026 happens twice in New York; the first is summer time, 05:30 UTC.
    expect(
      momentOf(
        allDayOn("2026-11-01"),
        { daysBefore: 0, minute: 90 },
        "America/New_York",
      ).toISOString(),
    ).toBe("2026-11-01T05:30:00.000Z");
  });
});

const next = (one: EventSeries, choices: readonly ReminderChoice[], after: string, zone = "UTC") =>
  nextEventReminder(one, () => choices, zone, new Date(after));

describe("nextEventReminder", () => {
  it("is the one reminder of an event that doesn't repeat, then none", () => {
    const single = series();
    const first = next(single, [{ minutesBefore: 60 }], "2026-01-01T00:00:00Z");
    expect(iso(first)).toBe("2026-03-02T15:00:00.000Z");
    expect(first?.of.key).toBeNull();
    expect(first?.choices).toEqual([{ minutesBefore: 60 }]);
    expect(next(single, [{ minutesBefore: 60 }], "2026-03-02T15:00:00Z")).toBeUndefined();
  });

  it("is the moment after the given one, never the given one itself", () => {
    const weekly = series({ repeat: weeklyOnMonday });
    expect(iso(next(weekly, [{ minutesBefore: 0 }], "2026-03-02T16:00:00Z"))).toBe(
      "2026-03-09T16:00:00.000Z",
    );
  });

  it("finds a reminder that falls a week before an occurrence, after the earlier occurrence's start", () => {
    const weekly = series({ repeat: weeklyOnMonday });
    // A week before the 16th is the 9th at 16:00 UTC; the 2nd's own start has passed.
    expect(iso(next(weekly, [{ minutesBefore: 10080 }], "2026-03-02T16:30:00Z"))).toBe(
      "2026-03-09T16:00:00.000Z",
    );
  });

  it("walks a weekly series with 1 week before and at start, interleaved, across a clock change", () => {
    const weekly = series({ repeat: weeklyOnMonday });
    const choices: ReminderChoice[] = [{ minutesBefore: 10080 }, { minutesBefore: 0 }];
    const moments: string[] = [];
    let after = new Date("2026-03-09T17:00:00Z");
    for (let step = 0; step < 5; step += 1) {
      const reminder = nextEventReminder(weekly, () => choices, "UTC", after);
      if (reminder === undefined) break;
      moments.push(`${reminder.moment.toISOString()} ${String(reminder.choices.length)}`);
      after = reminder.moment;
    }
    // 17:00 is 16:00 UTC until 29 March and 15:00 UTC from then on, so a week before the 30th
    // (23 March, 15:00 UTC) falls an hour before the start of the 23rd. The other weeks, both tie.
    expect(moments).toEqual([
      "2026-03-16T16:00:00.000Z 2",
      "2026-03-23T15:00:00.000Z 1",
      "2026-03-23T16:00:00.000Z 1",
      "2026-03-30T15:00:00.000Z 2",
      "2026-04-06T15:00:00.000Z 2",
    ]);
  });

  it("merges choices tied at the same moment", () => {
    const weekly = series({ repeat: weeklyOnMonday });
    const reminder = next(
      weekly,
      [{ minutesBefore: 10080 }, { minutesBefore: 0 }],
      "2026-03-05T00:00:00Z",
    );
    expect(iso(reminder)).toBe("2026-03-09T16:00:00.000Z");
    expect(reminder?.choices).toEqual([{ minutesBefore: 0 }, { minutesBefore: 10080 }]);
    expect(reminder?.of.key).toBe("2026-03-09T17:00");
  });

  it("skips an excluded occurrence", () => {
    const weekly = series({ repeat: weeklyOnMonday }, { exclusions: ["2026-03-09T17:00"] });
    expect(iso(next(weekly, [{ minutesBefore: 0 }], "2026-03-02T16:00:00Z"))).toBe(
      "2026-03-16T16:00:00.000Z",
    );
  });

  it("skips the reminder of an excluded occurrence that falls before the others", () => {
    const weekly = series({ repeat: weeklyOnMonday }, { exclusions: ["2026-03-16T17:00"] });
    // A week before the 16th would be the 9th at 16:00 UTC; it is gone with the occurrence.
    expect(iso(next(weekly, [{ minutesBefore: 10080 }], "2026-03-04T00:00:00Z"))).toBe(
      "2026-03-16T16:00:00.000Z",
    );
  });

  it("is none for a series that has ended", () => {
    const ended = series({
      repeat: { unit: "week", interval: 1, weekdays: [1], ends: { kind: "after", times: 2 } },
    });
    expect(next(ended, [{ minutesBefore: 0 }], "2026-03-09T16:00:00Z")).toBeUndefined();
  });

  it("is none for no choices", () => {
    expect(next(series({ repeat: weeklyOnMonday }), [], "2026-03-01T00:00:00Z")).toBeUndefined();
  });

  it("uses the member's zone for an all-day series' day reminders", () => {
    const yearlyHoliday = series({
      allDay: true,
      startLocal: "2026-06-10",
      endLocal: "2026-06-10",
      timeZone: null,
      repeat: { unit: "year", interval: 1, ends: { kind: "never" } },
    });
    const reminder = next(
      yearlyHoliday,
      [{ daysBefore: 1, minute: 1080 }],
      "2026-06-09T23:00:00Z",
      "America/New_York",
    );
    expect(iso(reminder)).toBe("2027-06-09T22:00:00.000Z");
  });
});

describe("nextEventReminder with a changed occurrence of the other kind", () => {
  const timedSeries: EventSeries = {
    ...series({ repeat: weeklyOnMonday, participantIds: ["me"] }),
    changedOccurrences: [
      {
        ...event(),
        id: "changed-1",
        seriesId: "event-1",
        originalStart: "2026-03-09T17:00",
        allDay: true,
        participantIds: ["me"],
        startLocal: "2026-03-10",
        endLocal: "2026-03-10",
        timeZone: null,
        createdAt: new Date(0),
        updatedAt: new Date(0),
      } satisfies ChangedOccurrence,
    ],
  };

  function choicesFor(own: readonly ReminderChoice[] | undefined) {
    return nextEventReminder(
      timedSeries,
      (occurrence) => effectiveReminders(occurrence, "me", own, defaultReminderSettings).choices,
      "UTC",
      new Date("2026-03-04T00:00:00Z"),
    );
  }

  it("reminds the changed all-day occurrence by the all-day default, not the own timed choice", () => {
    expect(occurrenceAt(timedSeries, "2026-03-09T17:00")?.allDay).toBe(true);
    // 18:00 the day before the changed occurrence's day, the 10th; the own 30 minutes is ignored.
    const first = choicesFor([{ minutesBefore: 30 }]);
    expect(iso(first)).toBe("2026-03-09T18:00:00.000Z");
    expect(first?.choices).toEqual([{ daysBefore: 1, minute: 1080 }]);
  });

  it("goes back to the own choice for the timed occurrences", () => {
    const own: ReminderChoice[] = [{ minutesBefore: 30 }];
    const reminder = nextEventReminder(
      timedSeries,
      (occurrence) => effectiveReminders(occurrence, "me", own, defaultReminderSettings).choices,
      "UTC",
      new Date("2026-03-09T18:00:00Z"),
    );
    expect(iso(reminder)).toBe("2026-03-16T15:30:00.000Z");
  });

  it("is the default of the kind for a member without own choices", () => {
    const first = choicesFor(undefined);
    expect(iso(first)).toBe("2026-03-09T18:00:00.000Z");
    expect(first?.choices).toEqual([{ daysBefore: 1, minute: 1080 }]);
  });

  it("reminds a member who takes part in the changed occurrence alone of that one", () => {
    const changedOnly: EventSeries = {
      ...timedSeries,
      event: { ...timedSeries.event, participantIds: [] },
    };
    const reminder = nextEventReminder(
      changedOnly,
      (occurrence) =>
        effectiveReminders(occurrence, "me", undefined, defaultReminderSettings).choices,
      "UTC",
      new Date("2026-03-04T00:00:00Z"),
    );
    expect(iso(reminder)).toBe("2026-03-09T18:00:00.000Z");
  });

  it("asks only the series and its changed occurrence for a member who takes part in neither", () => {
    const choicesOf = vi.fn<(occurrence: RemindingOccurrence) => readonly ReminderChoice[]>(
      (occurrence) =>
        effectiveReminders(occurrence, "someone-else", undefined, defaultReminderSettings).choices,
    );
    expect(
      nextEventReminder(timedSeries, choicesOf, "UTC", new Date("2026-03-04T00:00:00Z")),
    ).toBeUndefined();
    expect(choicesOf).toHaveBeenCalledTimes(2);
  });
});

describe("nextBirthdayReminder", () => {
  const atEight: DayReminderChoice = { daysBefore: 0, minute: 8 * 60 };

  it("is 08:00 on the birthday, on the member's wall clock", () => {
    const reminder = nextBirthdayReminder(
      { day: 15, month: 6 },
      atEight,
      "Europe/Warsaw",
      new Date("2026-01-01T00:00:00Z"),
    );
    expect(iso(reminder)).toBe("2026-06-15T06:00:00.000Z");
    expect(reminder?.of).toBe("2026-06-15");
    expect(reminder?.choices).toEqual([atEight]);
  });

  it("is the day before at 18:00 for 1 day before", () => {
    const reminder = nextBirthdayReminder(
      { day: 1, month: 1 },
      { daysBefore: 1, minute: 18 * 60 },
      "America/New_York",
      new Date("2026-06-01T00:00:00Z"),
    );
    // 31 December 2026, 18:00 EST.
    expect(iso(reminder)).toBe("2026-12-31T23:00:00.000Z");
    expect(reminder?.of).toBe("2027-01-01");
  });

  it("goes on to the next year once the moment has passed", () => {
    const reminder = nextBirthdayReminder(
      { day: 15, month: 6 },
      atEight,
      "UTC",
      new Date("2026-06-15T08:00:00Z"),
    );
    expect(iso(reminder)).toBe("2027-06-15T08:00:00.000Z");
  });

  it("finds a reminder before the birthday of a date whose own reminder has passed", () => {
    // 7 days before 1 January is in the old year; given after it, the next is a year on.
    const choice = { daysBefore: 7, minute: 0 };
    expect(
      iso(
        nextBirthdayReminder({ day: 3, month: 1 }, choice, "UTC", new Date("2026-12-20T00:00:00Z")),
      ),
    ).toBe("2026-12-27T00:00:00.000Z");
    expect(
      iso(
        nextBirthdayReminder({ day: 3, month: 1 }, choice, "UTC", new Date("2026-12-28T00:00:00Z")),
      ),
    ).toBe("2027-12-27T00:00:00.000Z");
  });

  it("puts a 29 February birthday on 28 February in a year without it", () => {
    const born = { day: 29, month: 2 };
    expect(iso(nextBirthdayReminder(born, atEight, "UTC", new Date("2027-01-01T00:00:00Z")))).toBe(
      "2027-02-28T08:00:00.000Z",
    );
    const leap = nextBirthdayReminder(born, atEight, "UTC", new Date("2027-03-01T00:00:00Z"));
    expect(iso(leap)).toBe("2028-02-29T08:00:00.000Z");
    expect(leap?.of).toBe("2028-02-29");
  });
});
