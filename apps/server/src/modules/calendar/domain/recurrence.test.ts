import { describe, expect, it } from "vitest";
import type { CalendarEvent, ChangedOccurrence, EventSeries, Repeat } from "./event.ts";
import {
  currentOccurrence,
  expandOccurrences,
  isOnSchedule,
  lastOccurrenceKey,
  nextOccurrence,
  occurrenceAt,
  occurrencesBefore,
  storedRangeOf,
  toRRule,
} from "./recurrence.ts";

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

function changed(
  originalStart: string,
  overrides: Partial<ChangedOccurrence> = {},
): ChangedOccurrence {
  return {
    ...event(),
    id: `changed-${originalStart}`,
    seriesId: "event-1",
    originalStart,
    startLocal: originalStart,
    endLocal: originalStart.replace("T17:00", "T18:00"),
    ...overrides,
  };
}

const weeklyOnMonday: Repeat = {
  unit: "week",
  interval: 1,
  weekdays: [1],
  ends: { kind: "never" },
};

function range(from: string, to: string, timeZone?: string) {
  return {
    from: new Date(from),
    to: new Date(to),
    ...(timeZone === undefined ? {} : { timeZone }),
  };
}

function keys(occurrences: readonly { readonly key: string | null }[]): (string | null)[] {
  return occurrences.map((one) => one.key);
}

function starts(occurrences: readonly { readonly start: Date }[]): string[] {
  return occurrences.map((one) => one.start.toISOString());
}

describe("expandOccurrences", () => {
  it("keeps a weekly 17:00 Europe/Warsaw event at 17:00 across both daylight-saving changes", () => {
    const weekly = series({
      repeat: { unit: "week", interval: 1, weekdays: [1], ends: { kind: "never" } },
    });
    const occurrences = expandOccurrences(weekly, {
      from: new Date("2026-03-01T00:00Z"),
      to: new Date("2026-11-30T00:00Z"),
    });
    expect(occurrences.length).toBeGreaterThan(30);
    expect(occurrences.every((one) => one.startLocal.endsWith("T17:00"))).toBe(true);
    expect(occurrences[0]?.start.toISOString()).toBe("2026-03-02T16:00:00.000Z");
    expect(occurrences.find((one) => one.key === "2026-04-06T17:00")?.start.toISOString()).toBe(
      "2026-04-06T15:00:00.000Z",
    );
    expect(occurrences.find((one) => one.key === "2026-11-02T17:00")?.start.toISOString()).toBe(
      "2026-11-02T16:00:00.000Z",
    );
  });

  it("keeps a weekly 09:00 America/New_York event at 09:00 across its daylight-saving changes", () => {
    const weekly = series({
      startLocal: "2026-03-02T09:00",
      endLocal: "2026-03-02T10:00",
      timeZone: "America/New_York",
      repeat: weeklyOnMonday,
    });
    const occurrences = expandOccurrences(weekly, range("2026-03-01T00:00Z", "2026-11-10T00:00Z"));
    expect(occurrences.every((one) => one.startLocal.endsWith("T09:00"))).toBe(true);
    const at = (key: string) => occurrences.find((one) => one.key === key);
    expect(at("2026-03-02T09:00")?.start.toISOString()).toBe("2026-03-02T14:00:00.000Z");
    expect(at("2026-03-09T09:00")?.start.toISOString()).toBe("2026-03-09T13:00:00.000Z");
    expect(at("2026-10-26T09:00")?.start.toISOString()).toBe("2026-10-26T13:00:00.000Z");
    expect(at("2026-11-02T09:00")?.start.toISOString()).toBe("2026-11-02T14:00:00.000Z");
    expect(at("2026-11-02T09:00")?.end.toISOString()).toBe("2026-11-02T15:00:00.000Z");
  });

  it("moves a start a clock-forward gap skips on that day alone, keeping its key", () => {
    const daily = series({
      startLocal: "2026-03-29T02:30",
      endLocal: "2026-03-29T04:30",
      repeat: { unit: "day", interval: 1, ends: { kind: "after", times: 3 } },
    });
    const occurrences = expandOccurrences(daily, range("2026-03-28T00:00Z", "2026-04-05T00:00Z"));
    expect(keys(occurrences)).toEqual(["2026-03-29T02:30", "2026-03-30T02:30", "2026-03-31T02:30"]);
    // 03:30 CEST, then 02:30 CEST on the days after.
    expect(starts(occurrences)).toEqual([
      "2026-03-29T01:30:00.000Z",
      "2026-03-30T00:30:00.000Z",
      "2026-03-31T00:30:00.000Z",
    ]);
    expect(occurrences[0]?.end.toISOString()).toBe("2026-03-29T02:30:00.000Z");
  });

  it("falls on a shorter month's last day for a monthly repeat on the 31st", () => {
    const monthly = series({
      startLocal: "2026-01-31T09:00",
      endLocal: "2026-01-31T10:00",
      repeat: { unit: "month", interval: 1, dayOfMonth: 31, ends: { kind: "never" } },
    });
    const occurrences = expandOccurrences(monthly, range("2026-01-01T00:00Z", "2026-05-15T00:00Z"));
    expect(keys(occurrences)).toEqual([
      "2026-01-31T09:00",
      "2026-02-28T09:00",
      "2026-03-31T09:00",
      "2026-04-30T09:00",
    ]);
  });

  it("falls on 28 February outside leap years for a yearly repeat on 29 February", () => {
    const yearly = series({
      allDay: true,
      startLocal: "2024-02-29",
      endLocal: "2024-02-29",
      timeZone: null,
      repeat: { unit: "year", interval: 1, ends: { kind: "never" } },
    });
    const occurrences = expandOccurrences(yearly, range("2024-01-01T00:00Z", "2028-12-31T00:00Z"));
    expect(keys(occurrences)).toEqual([
      "2024-02-29",
      "2025-02-28",
      "2026-02-28",
      "2027-02-28",
      "2028-02-29",
    ]);
  });

  it("starts no occurrence after the day a series ends on", () => {
    const daily = series({
      repeat: { unit: "day", interval: 1, ends: { kind: "on", date: "2026-03-05" } },
    });
    const occurrences = expandOccurrences(daily, range("2026-03-01T00:00Z", "2026-04-01T00:00Z"));
    expect(keys(occurrences)).toEqual([
      "2026-03-02T17:00",
      "2026-03-03T17:00",
      "2026-03-04T17:00",
      "2026-03-05T17:00",
    ]);
  });

  it("stops after N times", () => {
    const weekly = series({ repeat: { ...weeklyOnMonday, ends: { kind: "after", times: 3 } } });
    const occurrences = expandOccurrences(weekly, range("2026-03-01T00:00Z", "2026-06-01T00:00Z"));
    expect(keys(occurrences)).toEqual(["2026-03-02T17:00", "2026-03-09T17:00", "2026-03-16T17:00"]);
  });

  it("skips weeks by the interval, on each of its weekdays", () => {
    const fortnightly = series({
      repeat: { unit: "week", interval: 2, weekdays: [3, 1], ends: { kind: "never" } },
    });
    const occurrences = expandOccurrences(
      fortnightly,
      range("2026-03-01T00:00Z", "2026-04-02T00:00Z"),
    );
    expect(keys(occurrences)).toEqual([
      "2026-03-02T17:00",
      "2026-03-04T17:00",
      "2026-03-16T17:00",
      "2026-03-18T17:00",
      "2026-03-30T17:00",
      "2026-04-01T17:00",
    ]);
  });

  it("skips days by the interval", () => {
    const everyThirdDay = series({
      repeat: { unit: "day", interval: 3, ends: { kind: "after", times: 3 } },
    });
    expect(
      keys(expandOccurrences(everyThirdDay, range("2026-03-01T00:00Z", "2026-04-01T00:00Z"))),
    ).toEqual(["2026-03-02T17:00", "2026-03-05T17:00", "2026-03-08T17:00"]);
  });

  describe("all-day events", () => {
    const allDay = {
      allDay: true,
      startLocal: "2026-03-10",
      endLocal: "2026-03-11",
      timeZone: null,
    };

    it("takes the dates, its end its last day, on UTC's days by default", () => {
      const [occurrence] = expandOccurrences(
        series(allDay),
        range("2026-03-01T00:00Z", "2026-04-01T00:00Z"),
      );
      expect(occurrence?.key).toBeNull();
      expect(occurrence?.start.toISOString()).toBe("2026-03-10T00:00:00.000Z");
      expect(occurrence?.end.toISOString()).toBe("2026-03-12T00:00:00.000Z");
      expect(occurrence?.timeZone).toBeNull();
    });

    it("places the days in the range's zone", () => {
      const [occurrence] = expandOccurrences(
        series(allDay),
        range("2026-03-01T00:00Z", "2026-04-01T00:00Z", "Europe/Warsaw"),
      );
      expect(occurrence?.start.toISOString()).toBe("2026-03-09T23:00:00.000Z");
      expect(occurrence?.end.toISOString()).toBe("2026-03-11T23:00:00.000Z");
    });

    it("repeats by days, keyed by date", () => {
      const weekly = series({
        ...allDay,
        endLocal: "2026-03-10",
        repeat: { unit: "week", interval: 1, weekdays: [2], ends: { kind: "after", times: 2 } },
      });
      const occurrences = expandOccurrences(
        weekly,
        range("2026-03-01T00:00Z", "2026-04-01T00:00Z", "America/New_York"),
      );
      expect(keys(occurrences)).toEqual(["2026-03-10", "2026-03-17"]);
      expect(starts(occurrences)).toEqual(["2026-03-10T04:00:00.000Z", "2026-03-17T04:00:00.000Z"]);
      expect(occurrences.map((one) => one.endLocal)).toEqual(["2026-03-10", "2026-03-17"]);
    });
  });

  describe("exclusions and changed occurrences", () => {
    const weekly = series(
      { repeat: weeklyOnMonday },
      {
        exclusions: ["2026-03-09T17:00", "2026-03-23T17:00"],
        changedOccurrences: [
          changed("2026-03-16T17:00", {
            title: "Swimming, moved",
            startLocal: "2026-03-20T10:00",
            endLocal: "2026-03-20T11:00",
          }),
          // Deleted after it was changed: the exclusion wins.
          changed("2026-03-23T17:00"),
          // Moved out of the range from inside it.
          changed("2026-03-30T17:00", {
            startLocal: "2026-04-10T17:00",
            endLocal: "2026-04-10T18:00",
          }),
          // Moved into the range from outside it.
          changed("2026-04-06T17:00", {
            startLocal: "2026-03-25T17:00",
            endLocal: "2026-03-25T18:00",
          }),
        ],
      },
    );
    const march = range("2026-03-01T00:00Z", "2026-04-01T00:00Z");

    it("leaves out deleted occurrences and puts changed ones at their new time", () => {
      const occurrences = expandOccurrences(weekly, march);
      expect(keys(occurrences)).toEqual([
        "2026-03-02T17:00",
        "2026-03-16T17:00",
        "2026-04-06T17:00",
      ]);
      expect(occurrences.map((one) => one.changed)).toEqual([false, true, true]);
      expect(starts(occurrences)).toEqual([
        "2026-03-02T16:00:00.000Z",
        "2026-03-20T09:00:00.000Z",
        "2026-03-25T16:00:00.000Z",
      ]);
      expect(occurrences[1]?.title).toBe("Swimming, moved");
      expect(occurrences[1]?.startLocal).toBe("2026-03-20T10:00");
      expect(occurrences.every((one) => one.repeats && one.eventId === "event-1")).toBe(true);
    });

    it("finds a changed occurrence moved after the range in the range it moved to", () => {
      const april = expandOccurrences(weekly, range("2026-04-01T00:00Z", "2026-04-15T00:00Z"));
      expect(keys(april)).toEqual(["2026-03-30T17:00", "2026-04-13T17:00"]);
      expect(april[0]?.start.toISOString()).toBe("2026-04-10T15:00:00.000Z");
    });
  });

  describe("the range", () => {
    // 16:00Z to 17:00Z.
    const single = series();

    it("takes an occurrence it cuts partly", () => {
      expect(
        expandOccurrences(single, range("2026-03-02T16:30Z", "2026-03-02T16:45Z")),
      ).toHaveLength(1);
      expect(
        expandOccurrences(single, range("2026-03-02T15:00Z", "2026-03-02T16:01Z")),
      ).toHaveLength(1);
      expect(
        expandOccurrences(single, range("2026-03-02T16:59Z", "2026-03-03T00:00Z")),
      ).toHaveLength(1);
    });

    it("leaves out one that ends as it starts, or starts as it ends", () => {
      expect(expandOccurrences(single, range("2026-03-02T17:00Z", "2026-03-03T00:00Z"))).toEqual(
        [],
      );
      expect(expandOccurrences(single, range("2026-03-02T00:00Z", "2026-03-02T16:00Z"))).toEqual(
        [],
      );
    });

    it("takes a series' occurrence that started before the range and still goes on", () => {
      const long = series({
        startLocal: "2026-03-02T22:00",
        endLocal: "2026-03-03T02:00",
        repeat: { unit: "day", interval: 1, ends: { kind: "never" } },
      });
      const occurrences = expandOccurrences(long, range("2026-03-03T00:00Z", "2026-03-03T12:00Z"));
      expect(keys(occurrences)).toEqual(["2026-03-02T22:00"]);
    });

    it("takes a zero-length occurrence that starts in it", () => {
      const instant = series({ endLocal: "2026-03-02T17:00" });
      expect(
        expandOccurrences(instant, range("2026-03-02T16:00Z", "2026-03-02T16:01Z")),
      ).toHaveLength(1);
      expect(expandOccurrences(instant, range("2026-03-02T16:01Z", "2026-03-02T17:00Z"))).toEqual(
        [],
      );
    });
  });

  it("gives at most `limit` occurrences, the first ones", () => {
    const daily = series({ repeat: { unit: "day", interval: 1, ends: { kind: "never" } } });
    const occurrences = expandOccurrences(
      daily,
      range("2026-03-01T00:00Z", "2027-03-01T00:00Z"),
      5,
    );
    expect(keys(occurrences)).toEqual([
      "2026-03-02T17:00",
      "2026-03-03T17:00",
      "2026-03-04T17:00",
      "2026-03-05T17:00",
      "2026-03-06T17:00",
    ]);
  });
});

describe("toRRule", () => {
  const timed = { startLocal: "2026-03-02T17:00", timeZone: "Europe/Warsaw", allDay: false };

  it("writes a daily rule", () => {
    expect(toRRule({ unit: "day", interval: 1, ends: { kind: "never" } }, timed)).toBe(
      "FREQ=DAILY",
    );
  });

  it("writes a weekly rule with its weekdays in order, its interval and count", () => {
    expect(
      toRRule(
        { unit: "week", interval: 2, weekdays: [5, 1, 3], ends: { kind: "after", times: 10 } },
        timed,
      ),
    ).toBe("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE,FR;WKST=MO;COUNT=10");
  });

  it("writes a monthly rule", () => {
    expect(
      toRRule({ unit: "month", interval: 3, dayOfMonth: 2, ends: { kind: "never" } }, timed),
    ).toBe("FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=2");
    expect(
      toRRule(
        { unit: "month", interval: 1, dayOfMonth: 31, ends: { kind: "on", date: "2026-12-31" } },
        { startLocal: "2026-01-31T09:00", timeZone: "Europe/Warsaw", allDay: false },
      ),
    ).toBe("FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1;UNTIL=20261231T225900Z");
  });

  it("writes a yearly rule on the start's day, 29 February falling on 28", () => {
    const yearly: Repeat = { unit: "year", interval: 1, ends: { kind: "never" } };
    expect(toRRule(yearly, { startLocal: "2026-07-04", timeZone: null, allDay: true })).toBe(
      "FREQ=YEARLY;BYMONTH=7;BYMONTHDAY=4",
    );
    expect(toRRule(yearly, { startLocal: "2024-02-29", timeZone: null, allDay: true })).toBe(
      "FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1",
    );
  });

  it("ends an all-day rule on a date", () => {
    expect(
      toRRule(
        { unit: "day", interval: 1, ends: { kind: "on", date: "2026-12-31" } },
        { startLocal: "2026-03-02", timeZone: null, allDay: true },
      ),
    ).toBe("FREQ=DAILY;UNTIL=20261231");
  });

  it("ends a timed rule at 23:59 local on its end day, in UTC", () => {
    expect(toRRule({ ...weeklyOnMonday, ends: { kind: "on", date: "2026-07-31" } }, timed)).toBe(
      "FREQ=WEEKLY;BYDAY=MO;WKST=MO;UNTIL=20260731T215900Z",
    );
  });
});

const dailyUntil = (ends: Repeat["ends"]) => series({ repeat: { unit: "day", interval: 1, ends } });

describe("currentOccurrence", () => {
  const none = new Set<string>();
  const shown = (of: EventSeries, now: string, leftOut: ReadonlySet<string> = none) =>
    currentOccurrence(of, new Date(now), "Europe/Warsaw", leftOut)?.key;

  it("gives the occurrence going on, then the next, past those left out", () => {
    const weekly = series({ repeat: weeklyOnMonday });
    expect(shown(weekly, "2026-03-09T16:30Z")).toBe("2026-03-09T17:00");
    expect(shown(weekly, "2026-03-09T17:00Z")).toBe("2026-03-16T17:00");
    expect(shown(weekly, "2026-03-09T17:00Z", new Set(["2026-03-16T17:00"]))).toBe(
      "2026-03-23T17:00",
    );
  });

  it("gives the last one of a series that has ended, however long and long ago", () => {
    expect(shown(dailyUntil({ kind: "after", times: 1500 }), "2040-01-01T00:00Z")).toBe(
      "2030-04-09T17:00",
    );
    const ended = dailyUntil({ kind: "on", date: "2026-03-20" });
    expect(shown(ended, "2040-01-01T00:00Z")).toBe("2026-03-20T17:00");
    expect(shown(ended, "2040-01-01T00:00Z", new Set(["2026-03-20T17:00"]))).toBe(
      "2026-03-19T17:00",
    );
  });

  it("gives a changed occurrence moved past the end of its series", () => {
    const moved = series(
      { repeat: { ...weeklyOnMonday, ends: { kind: "after", times: 2 } } },
      {
        changedOccurrences: [
          changed("2026-03-02T17:00", {
            startLocal: "2026-05-01T17:00",
            endLocal: "2026-05-01T18:00",
          }),
        ],
      },
    );
    expect(shown(moved, "2026-06-01T00:00Z")).toBe("2026-03-02T17:00");
  });
});

describe("nextOccurrence", () => {
  const weekly = series({ repeat: weeklyOnMonday });

  it("gives the first occurrence that starts after the moment", () => {
    expect(nextOccurrence(weekly, new Date("2026-03-01T00:00Z"))?.key).toBe("2026-03-02T17:00");
    expect(nextOccurrence(weekly, new Date("2026-03-02T16:00Z"))?.key).toBe("2026-03-09T17:00");
    expect(nextOccurrence(weekly, new Date("2026-03-03T00:00Z"))?.start.toISOString()).toBe(
      "2026-03-09T16:00:00.000Z",
    );
  });

  it("gives undefined once the series has ended", () => {
    const ended = series({
      repeat: { ...weeklyOnMonday, ends: { kind: "on", date: "2026-03-10" } },
    });
    expect(nextOccurrence(ended, new Date("2026-03-10T00:00Z"))).toBeUndefined();
    const counted = series({ repeat: { ...weeklyOnMonday, ends: { kind: "after", times: 2 } } });
    expect(nextOccurrence(counted, new Date("2026-03-09T16:00Z"))).toBeUndefined();
  });

  it("finds a yearly occurrence far ahead", () => {
    const yearly = series({
      allDay: true,
      startLocal: "2024-02-29",
      endLocal: "2024-02-29",
      timeZone: null,
      repeat: { unit: "year", interval: 1, ends: { kind: "never" } },
    });
    expect(nextOccurrence(yearly, new Date("2026-03-01T00:00Z"))?.key).toBe("2027-02-28");
    const everyTenYears = series({
      allDay: true,
      startLocal: "2020-05-01",
      endLocal: "2020-05-01",
      timeZone: null,
      repeat: { unit: "year", interval: 10, ends: { kind: "never" } },
    });
    expect(nextOccurrence(everyTenYears, new Date("2021-01-01T00:00Z"))?.key).toBe("2030-05-01");
  });

  it("gives a single event before it starts, and nothing after", () => {
    expect(nextOccurrence(series(), new Date("2026-03-01T00:00Z"))?.key).toBeNull();
    expect(nextOccurrence(series(), new Date("2026-03-02T16:00Z"))).toBeUndefined();
  });
});

describe("occurrenceAt", () => {
  const weekly = series(
    { repeat: { ...weeklyOnMonday, ends: { kind: "on", date: "2026-06-30" } } },
    {
      exclusions: ["2026-03-09T17:00"],
      changedOccurrences: [
        changed("2026-03-16T17:00", {
          startLocal: "2026-03-17T08:00",
          endLocal: "2026-03-17T09:00",
        }),
      ],
    },
  );

  it("gives an occurrence on the schedule", () => {
    const occurrence = occurrenceAt(weekly, "2026-04-06T17:00");
    expect(occurrence?.start.toISOString()).toBe("2026-04-06T15:00:00.000Z");
    expect(occurrence?.end.toISOString()).toBe("2026-04-06T16:00:00.000Z");
    expect(occurrence?.changed).toBe(false);
  });

  it("gives undefined off the schedule, after its end, or without a key", () => {
    expect(occurrenceAt(weekly, "2026-03-10T17:00")).toBeUndefined();
    expect(occurrenceAt(weekly, "2026-03-02T18:00")).toBeUndefined();
    expect(occurrenceAt(weekly, "2026-03-02")).toBeUndefined();
    expect(occurrenceAt(weekly, "2026-07-06T17:00")).toBeUndefined();
    expect(occurrenceAt(weekly, null)).toBeUndefined();
  });

  it("gives undefined for an occurrence deleted alone", () => {
    expect(occurrenceAt(weekly, "2026-03-09T17:00")).toBeUndefined();
  });

  it("gives a changed occurrence as it was changed", () => {
    const occurrence = occurrenceAt(weekly, "2026-03-16T17:00");
    expect(occurrence?.changed).toBe(true);
    expect(occurrence?.key).toBe("2026-03-16T17:00");
    expect(occurrence?.startLocal).toBe("2026-03-17T08:00");
    expect(occurrence?.start.toISOString()).toBe("2026-03-17T07:00:00.000Z");
  });

  it("gives an event that doesn't repeat by the key null alone", () => {
    expect(occurrenceAt(series(), null)?.start.toISOString()).toBe("2026-03-02T16:00:00.000Z");
    expect(occurrenceAt(series(), "2026-03-02T17:00")).toBeUndefined();
  });
});

describe("isOnSchedule", () => {
  it("holds the series' own keys, deleted ones included", () => {
    const weekly = event({ repeat: { ...weeklyOnMonday, ends: { kind: "after", times: 3 } } });
    expect(isOnSchedule(weekly, "2026-03-02T17:00")).toBe(true);
    expect(isOnSchedule(weekly, "2026-03-16T17:00")).toBe(true);
    expect(isOnSchedule(weekly, "2026-03-23T17:00")).toBe(false);
    expect(isOnSchedule(weekly, "2026-02-23T17:00")).toBe(false);
    expect(isOnSchedule(weekly, "2026-03-03T17:00")).toBe(false);
    expect(isOnSchedule(weekly, "2026-03-09")).toBe(false);
    expect(isOnSchedule(event(), "2026-03-02T17:00")).toBe(false);
  });

  it("holds a monthly key moved to a shorter month's last day", () => {
    const monthly = event({
      startLocal: "2026-01-31T09:00",
      endLocal: "2026-01-31T10:00",
      repeat: { unit: "month", interval: 1, dayOfMonth: 31, ends: { kind: "never" } },
    });
    expect(isOnSchedule(monthly, "2026-02-28T09:00")).toBe(true);
    expect(isOnSchedule(monthly, "2026-02-27T09:00")).toBe(false);
    expect(isOnSchedule(monthly, "2026-03-30T09:00")).toBe(false);
  });

  it("holds an all-day series' dates", () => {
    const daily = event({
      allDay: true,
      startLocal: "2026-03-02",
      endLocal: "2026-03-02",
      timeZone: null,
      repeat: { unit: "day", interval: 2, ends: { kind: "on", date: "2026-03-10" } },
    });
    expect(isOnSchedule(daily, "2026-03-04")).toBe(true);
    expect(isOnSchedule(daily, "2026-03-05")).toBe(false);
    expect(isOnSchedule(daily, "2026-03-12")).toBe(false);
    expect(isOnSchedule(daily, "2026-03-04T00:00")).toBe(false);
  });
});

describe("occurrencesBefore", () => {
  it("counts the schedule's occurrences before the key", () => {
    const weekly = event({ repeat: { ...weeklyOnMonday, ends: { kind: "after", times: 10 } } });
    expect(occurrencesBefore(weekly, "2026-03-02T17:00")).toBe(0);
    expect(occurrencesBefore(weekly, "2026-03-23T17:00")).toBe(3);
    expect(occurrencesBefore(event(), "2026-03-23T17:00")).toBe(0);
  });
});

describe("lastOccurrenceKey", () => {
  it("is null for a series that never ends, the start for an event that doesn't repeat", () => {
    expect(lastOccurrenceKey(event({ repeat: weeklyOnMonday }))).toBeNull();
    expect(lastOccurrenceKey(event())).toBe("2026-03-02T17:00");
  });

  it("is the last of N times", () => {
    expect(
      lastOccurrenceKey(
        event({ repeat: { ...weeklyOnMonday, ends: { kind: "after", times: 3 } } }),
      ),
    ).toBe("2026-03-16T17:00");
  });

  it("is the last on or before the end day", () => {
    expect(
      lastOccurrenceKey(
        event({ repeat: { ...weeklyOnMonday, ends: { kind: "on", date: "2026-03-20" } } }),
      ),
    ).toBe("2026-03-16T17:00");
    expect(
      lastOccurrenceKey(
        event({ repeat: { unit: "day", interval: 1, ends: { kind: "on", date: "2026-03-05" } } }),
      ),
    ).toBe("2026-03-05T17:00");
    expect(
      lastOccurrenceKey(
        event({
          allDay: true,
          startLocal: "2026-01-31",
          endLocal: "2026-01-31",
          timeZone: null,
          repeat: {
            unit: "month",
            interval: 1,
            dayOfMonth: 31,
            ends: { kind: "on", date: "2026-04-30" },
          },
        }),
      ),
    ).toBe("2026-04-30");
  });
});

describe("storedRangeOf", () => {
  it("keeps a timed event's moments in its zone", () => {
    expect(storedRangeOf(event())).toEqual({
      startsAt: new Date("2026-03-02T16:00Z"),
      endsAt: new Date("2026-03-02T17:00Z"),
      repeatEndsAt: null,
    });
  });

  it("widens an all-day event by 14 hours each way", () => {
    expect(
      storedRangeOf(
        event({ allDay: true, startLocal: "2026-03-10", endLocal: "2026-03-11", timeZone: null }),
      ),
    ).toEqual({
      startsAt: new Date("2026-03-09T10:00Z"),
      endsAt: new Date("2026-03-12T14:00Z"),
      repeatEndsAt: null,
    });
  });

  it("keeps when the last occurrence ends, or null for a series that never ends", () => {
    expect(storedRangeOf(event({ repeat: weeklyOnMonday })).repeatEndsAt).toBeNull();
    expect(
      storedRangeOf(event({ repeat: { ...weeklyOnMonday, ends: { kind: "after", times: 6 } } }))
        .repeatEndsAt,
    ).toEqual(new Date("2026-04-06T16:00Z"));
    expect(
      storedRangeOf(
        event({
          allDay: true,
          startLocal: "2026-03-10",
          endLocal: "2026-03-11",
          timeZone: null,
          repeat: { unit: "day", interval: 7, ends: { kind: "on", date: "2026-03-20" } },
        }),
      ).repeatEndsAt,
    ).toEqual(new Date("2026-03-19T14:00Z"));
  });
});
