import { describe, expect, it } from "vitest";
import {
  DEFAULT_QUIET_HOURS,
  formatTimeOfDay,
  isWithinQuietHours,
  localMinuteOf,
  MINUTES_PER_DAY,
  parseTimeOfDay,
} from "./quiet-hours.ts";

const WARSAW = "Europe/Warsaw";
const MINUTE_MS = 60 * 1000;

const at = (iso: string): Date => new Date(iso);
const time = (hhmm: string): number => parseTimeOfDay(hhmm);

/** Whether the moment is quiet for quiet hours of `from` to `to`, both `HH:MM`. */
function quiet(iso: string, zone: string, from: string, to: string): boolean {
  return isWithinQuietHours(at(iso), zone, time(from), time(to));
}

/** How many minutes from `start` up to, not including, `end` are quiet. */
function quietMinutes(start: string, end: string, zone: string, from: string, to: string): number {
  let count = 0;
  for (let moment = at(start).getTime(); moment < at(end).getTime(); moment += MINUTE_MS) {
    if (isWithinQuietHours(new Date(moment), zone, time(from), time(to))) count += 1;
  }
  return count;
}

describe("isWithinQuietHours", () => {
  it("holds a same-day range from its start, included, to its end, excluded", () => {
    expect(quiet("2026-06-10T12:59:00Z", "UTC", "13:00", "15:30")).toBe(false);
    expect(quiet("2026-06-10T13:00:00Z", "UTC", "13:00", "15:30")).toBe(true);
    expect(quiet("2026-06-10T14:00:00Z", "UTC", "13:00", "15:30")).toBe(true);
    expect(quiet("2026-06-10T15:29:59Z", "UTC", "13:00", "15:30")).toBe(true);
    expect(quiet("2026-06-10T15:30:00Z", "UTC", "13:00", "15:30")).toBe(false);
    expect(quiet("2026-06-10T00:00:00Z", "UTC", "13:00", "15:30")).toBe(false);
  });

  it("holds a range across midnight on both sides of it, its end excluded", () => {
    expect(quiet("2026-06-10T21:59:00Z", "UTC", "22:00", "07:00")).toBe(false);
    expect(quiet("2026-06-10T22:00:00Z", "UTC", "22:00", "07:00")).toBe(true);
    expect(quiet("2026-06-10T23:59:00Z", "UTC", "22:00", "07:00")).toBe(true);
    expect(quiet("2026-06-11T00:00:00Z", "UTC", "22:00", "07:00")).toBe(true);
    expect(quiet("2026-06-11T06:59:00Z", "UTC", "22:00", "07:00")).toBe(true);
    expect(quiet("2026-06-11T07:00:00Z", "UTC", "22:00", "07:00")).toBe(false);
    expect(quiet("2026-06-11T12:00:00Z", "UTC", "22:00", "07:00")).toBe(false);
  });

  it("holds a range starting or ending at midnight", () => {
    expect(quiet("2026-06-10T23:59:00Z", "UTC", "00:00", "06:00")).toBe(false);
    expect(quiet("2026-06-11T00:00:00Z", "UTC", "00:00", "06:00")).toBe(true);
    expect(quiet("2026-06-10T21:00:00Z", "UTC", "21:00", "00:00")).toBe(true);
    expect(quiet("2026-06-10T23:59:00Z", "UTC", "21:00", "00:00")).toBe(true);
    expect(quiet("2026-06-11T00:00:00Z", "UTC", "21:00", "00:00")).toBe(false);
  });

  it("reads the wall clock of the zone, not UTC", () => {
    // 21:30 UTC in June is 23:30 in Warsaw (CEST, UTC+2) and 17:30 in New York (EDT, UTC-4).
    expect(quiet("2026-06-10T21:30:00Z", WARSAW, "22:00", "07:00")).toBe(true);
    expect(quiet("2026-06-10T21:30:00Z", "UTC", "22:00", "07:00")).toBe(false);
    expect(quiet("2026-06-10T21:30:00Z", "America/New_York", "22:00", "07:00")).toBe(false);
    // In January Warsaw is UTC+1: 21:00 UTC is 22:00 there.
    expect(quiet("2026-01-10T20:59:00Z", WARSAW, "22:00", "07:00")).toBe(false);
    expect(quiet("2026-01-10T21:00:00Z", WARSAW, "22:00", "07:00")).toBe(true);
  });

  describe("on Warsaw's spring-forward night, 2026-03-29, when 02:00 jumps to 03:00", () => {
    it("is never quiet for quiet hours inside the skipped hour", () => {
      // 00:59 UTC is 01:59 CET; a minute later, 01:00 UTC, the clock shows 03:00 CEST.
      expect(localMinuteOf(at("2026-03-29T00:59:00Z"), WARSAW)).toBe(time("01:59"));
      expect(localMinuteOf(at("2026-03-29T01:00:00Z"), WARSAW)).toBe(time("03:00"));
      expect(quiet("2026-03-29T00:59:00Z", WARSAW, "02:00", "03:00")).toBe(false);
      expect(quiet("2026-03-29T01:00:00Z", WARSAW, "02:00", "03:00")).toBe(false);
      expect(
        quietMinutes("2026-03-28T23:00:00Z", "2026-03-29T03:00:00Z", WARSAW, "02:00", "03:00"),
      ).toBe(0);
    });

    it("holds 22:00 to 07:00 by the wall clock, an hour shorter", () => {
      // 22:00 CET on the 28th is 21:00 UTC; 07:00 CEST on the 29th is 05:00 UTC.
      expect(quiet("2026-03-28T20:59:00Z", WARSAW, "22:00", "07:00")).toBe(false);
      expect(quiet("2026-03-28T21:00:00Z", WARSAW, "22:00", "07:00")).toBe(true);
      expect(quiet("2026-03-29T01:00:00Z", WARSAW, "22:00", "07:00")).toBe(true);
      expect(quiet("2026-03-29T04:59:00Z", WARSAW, "22:00", "07:00")).toBe(true);
      expect(quiet("2026-03-29T05:00:00Z", WARSAW, "22:00", "07:00")).toBe(false);
      expect(
        quietMinutes("2026-03-28T12:00:00Z", "2026-03-29T12:00:00Z", WARSAW, "22:00", "07:00"),
      ).toBe(8 * 60);
    });
  });

  describe("on Warsaw's fall-back night, 2026-10-25, when 03:00 goes back to 02:00", () => {
    it("is quiet both times the clock shows the repeated hour", () => {
      // 00:00–00:59 UTC is 02:00–02:59 CEST; 01:00–01:59 UTC is 02:00–02:59 CET again.
      expect(localMinuteOf(at("2026-10-25T00:00:00Z"), WARSAW)).toBe(time("02:00"));
      expect(localMinuteOf(at("2026-10-25T01:00:00Z"), WARSAW)).toBe(time("02:00"));
      expect(quiet("2026-10-24T23:59:00Z", WARSAW, "02:00", "03:00")).toBe(false);
      expect(quiet("2026-10-25T00:00:00Z", WARSAW, "02:00", "03:00")).toBe(true);
      expect(quiet("2026-10-25T00:59:00Z", WARSAW, "02:00", "03:00")).toBe(true);
      expect(quiet("2026-10-25T01:00:00Z", WARSAW, "02:00", "03:00")).toBe(true);
      expect(quiet("2026-10-25T01:59:00Z", WARSAW, "02:00", "03:00")).toBe(true);
      expect(quiet("2026-10-25T02:00:00Z", WARSAW, "02:00", "03:00")).toBe(false);
      expect(
        quietMinutes("2026-10-24T22:00:00Z", "2026-10-25T04:00:00Z", WARSAW, "02:00", "03:00"),
      ).toBe(2 * 60);
    });

    it("holds 22:00 to 07:00 by the wall clock, an hour longer", () => {
      // 22:00 CEST on the 24th is 20:00 UTC; 07:00 CET on the 25th is 06:00 UTC.
      expect(quiet("2026-10-24T19:59:00Z", WARSAW, "22:00", "07:00")).toBe(false);
      expect(quiet("2026-10-24T20:00:00Z", WARSAW, "22:00", "07:00")).toBe(true);
      expect(quiet("2026-10-25T05:59:00Z", WARSAW, "22:00", "07:00")).toBe(true);
      expect(quiet("2026-10-25T06:00:00Z", WARSAW, "22:00", "07:00")).toBe(false);
      expect(
        quietMinutes("2026-10-24T12:00:00Z", "2026-10-25T12:00:00Z", WARSAW, "22:00", "07:00"),
      ).toBe(10 * 60);
    });
  });

  it("knows no daylight saving in UTC: 22:00 to 07:00 is 9 hours every night", () => {
    for (const night of ["2026-03-28", "2026-10-24"]) {
      const next = new Date(at(`${night}T12:00:00Z`).getTime() + 24 * 60 * MINUTE_MS);
      expect(quietMinutes(`${night}T12:00:00Z`, next.toISOString(), "UTC", "22:00", "07:00")).toBe(
        9 * 60,
      );
    }
  });
});

describe("localMinuteOf", () => {
  it("answers the minute after midnight, midnight as 0, never 24:00", () => {
    expect(localMinuteOf(at("2026-06-10T00:00:00Z"), "UTC")).toBe(0);
    expect(localMinuteOf(at("2026-06-10T23:59:59Z"), "UTC")).toBe(MINUTES_PER_DAY - 1);
    expect(localMinuteOf(at("2026-06-10T22:00:00Z"), WARSAW)).toBe(0);
  });
});

describe("times of day", () => {
  it("formats a minute after midnight as HH:MM", () => {
    expect(formatTimeOfDay(0)).toBe("00:00");
    expect(formatTimeOfDay(7 * 60 + 5)).toBe("07:05");
    expect(formatTimeOfDay(22 * 60)).toBe("22:00");
    expect(formatTimeOfDay(MINUTES_PER_DAY - 1)).toBe("23:59");
  });

  it("parses HH:MM as a minute after midnight", () => {
    expect(parseTimeOfDay("00:00")).toBe(0);
    expect(parseTimeOfDay("07:05")).toBe(425);
    expect(parseTimeOfDay("23:59")).toBe(MINUTES_PER_DAY - 1);
  });

  it("parses back every minute of the day it formats", () => {
    for (let minute = 0; minute < MINUTES_PER_DAY; minute += 1) {
      expect(parseTimeOfDay(formatTimeOfDay(minute))).toBe(minute);
    }
  });

  it("offers 22:00 to 07:00 by default", () => {
    expect(formatTimeOfDay(DEFAULT_QUIET_HOURS.startMinute)).toBe("22:00");
    expect(formatTimeOfDay(DEFAULT_QUIET_HOURS.endMinute)).toBe("07:00");
  });
});
