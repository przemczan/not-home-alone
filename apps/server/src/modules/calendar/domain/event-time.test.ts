import { describe, expect, it } from "vitest";
import {
  addDays,
  addDuration,
  durationOf,
  instantOf,
  isLocalDate,
  isLocalDateTime,
  isTimeZone,
  localDateOf,
  localOf,
  weekdayOf,
} from "./event-time.ts";

describe("formats", () => {
  it("reads days and wall-clock times, real ones alone", () => {
    expect(isLocalDate("2026-02-28")).toBe(true);
    expect(isLocalDate("2026-02-29")).toBe(false);
    expect(isLocalDate("2026-03-02T17:00")).toBe(false);
    expect(isLocalDateTime("2026-03-02T17:00")).toBe(true);
    expect(isLocalDateTime("2026-03-02T24:00")).toBe(false);
    expect(isLocalDateTime("2026-03-02T17:00:00")).toBe(false);
    expect(isLocalDateTime("2026-02-30T17:00")).toBe(false);
    expect(isLocalDateTime("2026-03-02")).toBe(false);
  });

  it("knows IANA zones", () => {
    expect(isTimeZone("Europe/Warsaw")).toBe(true);
    expect(isTimeZone("America/New_York")).toBe(true);
    expect(isTimeZone("Mars/Olympus_Mons")).toBe(false);
  });
});

describe("instantOf and localOf", () => {
  it("turn a wall-clock time into its moment in the zone and back", () => {
    for (const [local, zone, instant] of [
      ["2026-01-15T09:30", "Europe/Warsaw", "2026-01-15T08:30:00.000Z"],
      ["2026-07-15T09:30", "Europe/Warsaw", "2026-07-15T07:30:00.000Z"],
      ["2026-07-15T09:30", "America/New_York", "2026-07-15T13:30:00.000Z"],
      ["2026-12-31T23:59", "Pacific/Kiritimati", "2026-12-31T09:59:00.000Z"],
    ] as const) {
      expect(instantOf(local, zone).toISOString()).toBe(instant);
      expect(localOf(new Date(instant), zone)).toBe(local);
    }
  });

  it("gives a day's start in the zone", () => {
    expect(instantOf("2026-03-10", "Europe/Warsaw").toISOString()).toBe("2026-03-09T23:00:00.000Z");
    expect(localDateOf(new Date("2026-03-09T23:00Z"), "Europe/Warsaw")).toBe("2026-03-10");
    expect(localDateOf(new Date("2026-03-09T23:00Z"), "UTC")).toBe("2026-03-09");
  });

  it("moves a time a clock-forward gap skips forward by the gap", () => {
    expect(instantOf("2026-03-29T02:30", "Europe/Warsaw").toISOString()).toBe(
      "2026-03-29T01:30:00.000Z",
    );
    expect(localOf(new Date("2026-03-29T01:30Z"), "Europe/Warsaw")).toBe("2026-03-29T03:30");
    expect(instantOf("2026-03-08T02:30", "America/New_York").toISOString()).toBe(
      "2026-03-08T07:30:00.000Z",
    );
  });

  it("takes the first of a time a clock-back repeats", () => {
    expect(instantOf("2026-10-25T02:30", "Europe/Warsaw").toISOString()).toBe(
      "2026-10-25T00:30:00.000Z",
    );
    expect(localOf(new Date("2026-10-25T01:30Z"), "Europe/Warsaw")).toBe("2026-10-25T02:30");
    expect(instantOf("2026-11-01T01:30", "America/New_York").toISOString()).toBe(
      "2026-11-01T05:30:00.000Z",
    );
  });
});

describe("durationOf", () => {
  it("counts on the wall clock, a daylight-saving change between included", () => {
    // Seven hours pass, eight on the clock.
    expect(durationOf({ startLocal: "2026-03-28T22:00", endLocal: "2026-03-29T06:00" })).toEqual({
      days: 0,
      minutes: 480,
    });
    expect(durationOf({ startLocal: "2026-10-24T22:00", endLocal: "2026-10-25T06:00" })).toEqual({
      days: 0,
      minutes: 480,
    });
  });

  it("gives whole days, then minutes", () => {
    expect(durationOf({ startLocal: "2026-03-01T10:00", endLocal: "2026-03-03T12:30" })).toEqual({
      days: 2,
      minutes: 150,
    });
    expect(durationOf({ startLocal: "2026-03-01T10:00", endLocal: "2026-03-01T10:00" })).toEqual({
      days: 0,
      minutes: 0,
    });
  });

  it("gives an all-day event's days after its first", () => {
    expect(durationOf({ startLocal: "2026-03-10", endLocal: "2026-03-10" })).toEqual({
      days: 0,
      minutes: 0,
    });
    expect(durationOf({ startLocal: "2026-03-10", endLocal: "2026-03-12" })).toEqual({
      days: 2,
      minutes: 0,
    });
  });
});

describe("addDuration", () => {
  it("adds on the wall clock, in the same format", () => {
    expect(addDuration("2026-03-28T22:00", { days: 0, minutes: 480 })).toBe("2026-03-29T06:00");
    expect(addDuration("2026-03-01T10:00", { days: 2, minutes: 150 })).toBe("2026-03-03T12:30");
    expect(addDuration("2026-02-28", { days: 1, minutes: 0 })).toBe("2026-03-01");
  });

  it("undoes durationOf", () => {
    const event = { startLocal: "2026-10-24T23:15", endLocal: "2026-10-26T01:05" };
    expect(addDuration(event.startLocal, durationOf(event))).toBe(event.endLocal);
  });
});

describe("days", () => {
  it("adds days and reads ISO weekdays", () => {
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(weekdayOf("2026-03-02")).toBe(1);
    expect(weekdayOf("2026-03-08T23:59")).toBe(7);
  });
});
