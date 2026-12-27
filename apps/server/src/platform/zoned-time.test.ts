import { describe, expect, it } from "vitest";
import { addDays, localDay, localTime, zonedTime } from "./zoned-time.ts";

describe("zonedTime", () => {
  it.each([
    // Winter and summer time in Warsaw, either side of both changes of 2026.
    ["2026-03-28", 3, "Europe/Warsaw", "2026-03-28T02:00:00.000Z"],
    ["2026-03-29", 3, "Europe/Warsaw", "2026-03-29T01:00:00.000Z"],
    ["2026-10-24", 3, "Europe/Warsaw", "2026-10-24T01:00:00.000Z"],
    ["2026-10-25", 3, "Europe/Warsaw", "2026-10-25T02:00:00.000Z"],
    ["2026-12-12", 3, "UTC", "2026-12-12T03:00:00.000Z"],
    ["2026-12-12", 3, "Asia/Kolkata", "2026-12-11T21:30:00.000Z"],
    ["2026-07-01", 3, "America/Los_Angeles", "2026-07-01T10:00:00.000Z"],
  ])("finds %s %i:00 in %s", (day, hour, timeZone, expected) => {
    expect(zonedTime(day, hour, timeZone).toISOString()).toBe(expected);
  });

  it.each([
    // 02:00 doesn't exist as the clocks go from 02:00 to 03:00: the first instant after is 03:00.
    ["2026-03-29", "Europe/Warsaw", "2026-03-29T01:00:00.000Z"],
    ["2026-03-08", "America/New_York", "2026-03-08T07:00:00.000Z"],
  ])("answers the end of the gap for 02:00 on %s in %s", (day, timeZone, expected) => {
    expect(zonedTime(day, 2, timeZone).toISOString()).toBe(expected);
  });

  it("answers the first of the two 02:00s as the clocks go back", () => {
    expect(zonedTime("2026-10-25", 2, "Europe/Warsaw").toISOString()).toBe(
      "2026-10-25T00:00:00.000Z",
    );
  });

  it("finds a time between the hours, past the gap as the clocks go forward too", () => {
    expect(zonedTime("2026-12-12", 17, "Europe/Warsaw", 45).toISOString()).toBe(
      "2026-12-12T16:45:00.000Z",
    );
    expect(zonedTime("2026-03-29", 2, "Europe/Warsaw", 30).toISOString()).toBe(
      "2026-03-29T01:00:00.000Z",
    );
  });

  it("refuses a day that isn't YYYY-MM-DD", () => {
    expect(() => zonedTime("12/12/2026", 3, "UTC")).toThrow(RangeError);
  });
});

describe("localDay", () => {
  it.each([
    ["2026-12-12T22:59:59.999Z", "Europe/Warsaw", "2026-12-12"],
    ["2026-12-12T23:00:00.000Z", "Europe/Warsaw", "2026-12-13"],
    ["2026-12-12T03:00:00.000Z", "America/New_York", "2026-12-11"],
    ["2026-12-31T15:00:00.000Z", "Asia/Tokyo", "2027-01-01"],
  ])("reads %s in %s as %s", (instant, timeZone, expected) => {
    expect(localDay(new Date(instant), timeZone)).toBe(expected);
  });
});

describe("localTime", () => {
  it.each([
    ["2026-12-12T23:05:59.999Z", "Europe/Warsaw", "00:05"],
    ["2026-07-01T11:30:00.000Z", "Asia/Kolkata", "17:00"],
  ])("reads %s in %s as %s", (instant, timeZone, expected) => {
    expect(localTime(new Date(instant), timeZone)).toBe(expected);
  });
});

describe("addDays", () => {
  it("crosses months, years and leap days", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});
