import { describe, expect, it } from "vitest";
import {
  changesSchedule,
  movedWith,
  splitSeries,
  validateEvent,
  type CalendarEvent,
  type EventDraft,
  type EventSeries,
  type Repeat,
} from "./event.ts";
import {
  EventEndsBeforeStart,
  InvalidEvent,
  ParticipantNotAllowed,
  RepeatNotOnStart,
} from "./errors.ts";

function draft(overrides: Partial<EventDraft> = {}): EventDraft {
  return {
    title: "Swimming",
    description: "",
    place: "",
    placeLink: null,
    category: "sport",
    allDay: false,
    // A Monday.
    startLocal: "2026-03-02T17:00",
    endLocal: "2026-03-02T18:00",
    timeZone: "Europe/Warsaw",
    participantIds: [],
    ownerId: "owner",
    private: false,
    repeat: null,
    ...overrides,
  };
}

function event(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    ...draft(),
    id: "event-1",
    familyId: "family-1",
    birthYear: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...overrides,
  };
}

function series(overrides: Partial<CalendarEvent> = {}): EventSeries {
  return { event: event(overrides), changedOccurrences: [], exclusions: [] };
}

const weekly: Repeat = { unit: "week", interval: 1, weekdays: [1], ends: { kind: "never" } };

describe("validateEvent", () => {
  it("takes a timed event and an all-day one", () => {
    expect(() => validateEvent(draft())).not.toThrow();
    expect(() =>
      validateEvent(
        draft({ allDay: true, startLocal: "2026-03-02", endLocal: "2026-03-04", timeZone: null }),
      ),
    ).not.toThrow();
  });

  it("refuses a place both as text and as a link, and takes either alone", () => {
    const placeLink = { module: "places", itemId: "pool" };
    expect(() => validateEvent(draft({ place: "Pool", placeLink }))).toThrow(InvalidEvent);
    expect(() => validateEvent(draft({ placeLink }))).not.toThrow();
    expect(() => validateEvent(draft({ place: "Pool" }))).not.toThrow();
  });

  it("refuses times that don't fit allDay", () => {
    expect(() => validateEvent(draft({ allDay: true, timeZone: null }))).toThrow(InvalidEvent);
    expect(() =>
      validateEvent(draft({ startLocal: "2026-03-02", endLocal: "2026-03-02" })),
    ).toThrow(InvalidEvent);
    expect(() => validateEvent(draft({ startLocal: "2026-02-30T17:00" }))).toThrow(InvalidEvent);
  });

  it("refuses a zone on an all-day event, and a timed one without a known zone", () => {
    expect(() =>
      validateEvent(draft({ allDay: true, startLocal: "2026-03-02", endLocal: "2026-03-02" })),
    ).toThrow(InvalidEvent);
    expect(() => validateEvent(draft({ timeZone: null }))).toThrow(InvalidEvent);
    expect(() => validateEvent(draft({ timeZone: "Mars/Olympus_Mons" }))).toThrow(InvalidEvent);
  });

  it("refuses an end before the start, and takes one at it", () => {
    expect(() => validateEvent(draft({ endLocal: "2026-03-02T16:59" }))).toThrow(
      EventEndsBeforeStart,
    );
    expect(() =>
      validateEvent(
        draft({ allDay: true, startLocal: "2026-03-02", endLocal: "2026-03-01", timeZone: null }),
      ),
    ).toThrow(EventEndsBeforeStart);
    expect(() => validateEvent(draft({ endLocal: "2026-03-02T17:00" }))).not.toThrow();
  });

  it("refuses a weekly repeat without the start's weekday", () => {
    expect(() => validateEvent(draft({ repeat: { ...weekly, weekdays: [2, 3] } }))).toThrow(
      RepeatNotOnStart,
    );
    expect(() => validateEvent(draft({ repeat: { ...weekly, weekdays: [3, 1] } }))).not.toThrow();
  });

  it("refuses a monthly repeat on another day than the start's", () => {
    const monthly = { unit: "month", interval: 1, ends: { kind: "never" } } as const;
    expect(() => validateEvent(draft({ repeat: { ...monthly, dayOfMonth: 3 } }))).toThrow(
      RepeatNotOnStart,
    );
    expect(() => validateEvent(draft({ repeat: { ...monthly, dayOfMonth: 2 } }))).not.toThrow();
  });

  it("refuses a repeat ending before its first day", () => {
    expect(() =>
      validateEvent(draft({ repeat: { ...weekly, ends: { kind: "on", date: "2026-03-01" } } })),
    ).toThrow(InvalidEvent);
    expect(() =>
      validateEvent(draft({ repeat: { ...weekly, ends: { kind: "on", date: "2026-03-02" } } })),
    ).not.toThrow();
  });

  it("lets nobody but the owner take part in a private event", () => {
    expect(() =>
      validateEvent(draft({ private: true, participantIds: ["owner", "child"] })),
    ).toThrow(ParticipantNotAllowed);
    expect(() => validateEvent(draft({ private: true, participantIds: ["owner"] }))).not.toThrow();
    expect(() => validateEvent(draft({ participantIds: ["owner", "child"] }))).not.toThrow();
  });
});

describe("splitSeries", () => {
  it("ends a series that never ends the day before the occurrence", () => {
    const split = splitSeries(series({ repeat: weekly }), "2026-03-23T17:00", {});
    expect(split.ended).toEqual({ ...weekly, ends: { kind: "on", date: "2026-03-22" } });
    expect(split.following).toEqual({
      title: "Swimming",
      description: "",
      place: "",
      placeLink: null,
      category: "sport",
      allDay: false,
      startLocal: "2026-03-23T17:00",
      endLocal: "2026-03-23T18:00",
      timeZone: "Europe/Warsaw",
      participantIds: [],
      repeat: weekly,
    });
  });

  it("keeps an end by date for the new series", () => {
    const until = { ...weekly, ends: { kind: "on", date: "2026-06-30" } } as const;
    const split = splitSeries(series({ repeat: until }), "2026-03-23T17:00", {});
    expect(split.ended.ends).toEqual({ kind: "on", date: "2026-03-22" });
    expect(split.following.repeat).toEqual(until);
  });

  it("splits an end after N times into the occurrences before and from the key", () => {
    const tenTimes = { ...weekly, ends: { kind: "after", times: 10 } } as const;
    // The 4th occurrence.
    const split = splitSeries(series({ repeat: tenTimes }), "2026-03-23T17:00", {});
    expect(split.ended).toEqual({ ...weekly, ends: { kind: "after", times: 3 } });
    expect(split.following.repeat).toEqual({ ...weekly, ends: { kind: "after", times: 7 } });
  });

  it("makes the changes to the new series, a repeat of their own included", () => {
    const tenTimes = { ...weekly, ends: { kind: "after", times: 10 } } as const;
    const daily: Repeat = { unit: "day", interval: 1, ends: { kind: "never" } };
    const split = splitSeries(series({ repeat: tenTimes }), "2026-03-23T17:00", {
      title: "Swimming, later",
      startLocal: "2026-03-23T18:00",
      endLocal: "2026-03-23T19:30",
      repeat: daily,
    });
    expect(split.ended.ends).toEqual({ kind: "after", times: 3 });
    expect(split.following).toMatchObject({
      title: "Swimming, later",
      startLocal: "2026-03-23T18:00",
      endLocal: "2026-03-23T19:30",
      repeat: daily,
    });
  });

  it("keeps an all-day series' length from the key", () => {
    const split = splitSeries(
      series({
        allDay: true,
        startLocal: "2026-03-02",
        endLocal: "2026-03-03",
        timeZone: null,
        repeat: weekly,
      }),
      "2026-03-16",
      {},
    );
    expect(split.ended.ends).toEqual({ kind: "on", date: "2026-03-15" });
    expect(split.following).toMatchObject({ startLocal: "2026-03-16", endLocal: "2026-03-17" });
  });

  it("refuses the first occurrence, and an event that doesn't repeat", () => {
    expect(() => splitSeries(series({ repeat: weekly }), "2026-03-02T17:00", {})).toThrow(
      InvalidEvent,
    );
    expect(() => splitSeries(series(), "2026-03-09T17:00", {})).toThrow(InvalidEvent);
  });
});

describe("changesSchedule", () => {
  const repeating = event({ repeat: weekly });

  it("is true for a change of times, zone, all-day or repeat", () => {
    expect(changesSchedule(repeating, { startLocal: "2026-03-02T18:00" })).toBe(true);
    expect(changesSchedule(repeating, { endLocal: "2026-03-02T19:00" })).toBe(true);
    expect(changesSchedule(repeating, { timeZone: "Europe/London" })).toBe(true);
    expect(changesSchedule(repeating, { allDay: true })).toBe(true);
    expect(changesSchedule(repeating, { repeat: null })).toBe(true);
    expect(changesSchedule(repeating, { repeat: { ...weekly, interval: 2 } })).toBe(true);
    expect(changesSchedule(repeating, { repeat: { ...weekly, weekdays: [1, 3] } })).toBe(true);
    expect(
      changesSchedule(repeating, { repeat: { ...weekly, ends: { kind: "after", times: 3 } } }),
    ).toBe(true);
  });

  it("is false for the same values, a rule's weekdays in any order, or other fields", () => {
    const twoDays = event({ repeat: { ...weekly, weekdays: [1, 3] } });
    expect(changesSchedule(twoDays, { repeat: { ...weekly, weekdays: [3, 1] } })).toBe(false);
    expect(
      changesSchedule(repeating, {
        startLocal: "2026-03-02T17:00",
        timeZone: "Europe/Warsaw",
        allDay: false,
        repeat: { ends: { kind: "never" }, weekdays: [1], interval: 1, unit: "week" },
      }),
    ).toBe(false);
    expect(changesSchedule(repeating, { title: "Gym", participantIds: ["child"] })).toBe(false);
    expect(changesSchedule(event(), { repeat: null })).toBe(false);
  });
});

describe("movedWith", () => {
  it("moves the series by the occurrence's days, at its new time of day and length", () => {
    expect(
      movedWith("2026-03-02T09:00", "2026-03-04T09:00", {
        allDay: false,
        startLocal: "2026-03-05T23:30",
        endLocal: "2026-03-06T00:30",
      }),
    ).toEqual({ startLocal: "2026-03-03T23:30", endLocal: "2026-03-04T00:30" });
  });

  it("makes the series all-day, or timed, as the occurrence becomes", () => {
    expect(
      movedWith("2026-03-02T09:00", "2026-03-04T09:00", {
        allDay: true,
        startLocal: "2026-03-04",
        endLocal: "2026-03-05",
      }),
    ).toEqual({ startLocal: "2026-03-02", endLocal: "2026-03-03" });
    expect(
      movedWith("2026-03-02", "2026-03-04", {
        allDay: false,
        startLocal: "2026-03-03T18:00",
        endLocal: "2026-03-03T19:00",
      }),
    ).toEqual({ startLocal: "2026-03-01T18:00", endLocal: "2026-03-01T19:00" });
  });
});
