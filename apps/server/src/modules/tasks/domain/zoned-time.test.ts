import { describe, expect, it } from "vitest";
import { minuteOfDay, zonedTime } from "./zoned-time.ts";

describe("a wall-clock time in a time zone", () => {
  it.each([
    ["UTC", "UTC", "2027-01-15", "08:00", "2027-01-15T08:00:00.000Z"],
    ["Warsaw in winter", "Europe/Warsaw", "2027-01-15", "08:00", "2027-01-15T07:00:00.000Z"],
    ["Warsaw in summer", "Europe/Warsaw", "2027-07-15", "08:00", "2027-07-15T06:00:00.000Z"],
    ["Warsaw at midnight", "Europe/Warsaw", "2027-01-15", "00:00", "2027-01-14T23:00:00.000Z"],
    ["New York", "America/New_York", "2027-01-15", "23:30", "2027-01-16T04:30:00.000Z"],
    [
      "Kolkata, half an hour off",
      "Asia/Kolkata",
      "2027-01-15",
      "08:00",
      "2027-01-15T02:30:00.000Z",
    ],
    [
      "Auckland, a day ahead",
      "Pacific/Auckland",
      "2027-01-15",
      "08:00",
      "2027-01-14T19:00:00.000Z",
    ],
  ])("%s", (_name, zone, date, time, expected) => {
    expect(zonedTime(date, minuteOfDay(time), zone).toISOString()).toBe(expected);
  });

  it("moves a time the spring change skips forward by the gap: Warsaw's 02:30 on 2027-03-28 is 03:30", () => {
    expect(zonedTime("2027-03-28", minuteOfDay("02:30"), "Europe/Warsaw").toISOString()).toBe(
      "2027-03-28T01:30:00.000Z",
    );
  });

  it("takes the earlier of a time the autumn change repeats: Warsaw's 02:30 on 2027-10-31 in summer time", () => {
    expect(zonedTime("2027-10-31", minuteOfDay("02:30"), "Europe/Warsaw").toISOString()).toBe(
      "2027-10-31T00:30:00.000Z",
    );
  });

  it("reads the times either side of the changes on the right offset", () => {
    expect(zonedTime("2027-03-28", minuteOfDay("03:00"), "Europe/Warsaw").toISOString()).toBe(
      "2027-03-28T01:00:00.000Z",
    );
    expect(zonedTime("2027-03-28", minuteOfDay("01:59"), "Europe/Warsaw").toISOString()).toBe(
      "2027-03-28T00:59:00.000Z",
    );
    expect(zonedTime("2027-10-31", minuteOfDay("03:00"), "Europe/Warsaw").toISOString()).toBe(
      "2027-10-31T02:00:00.000Z",
    );
  });
});
