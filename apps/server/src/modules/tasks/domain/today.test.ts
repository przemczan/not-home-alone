import { describe, expect, it } from "vitest";
import { todayIn } from "./today.ts";

describe("today in a time zone", () => {
  it.each([
    ["UTC just before midnight", "UTC", "2026-12-14T23:59:59Z", "2026-12-14"],
    ["UTC at midnight", "UTC", "2026-12-15T00:00:00Z", "2026-12-15"],
    [
      "Warsaw, already tomorrow at 23:30 UTC",
      "Europe/Warsaw",
      "2026-12-14T23:30:00Z",
      "2026-12-15",
    ],
    ["Warsaw, still today at 22:59 UTC", "Europe/Warsaw", "2026-12-14T22:59:59Z", "2026-12-14"],
    [
      "New York, still yesterday at 01:00 UTC",
      "America/New_York",
      "2026-12-15T01:00:00Z",
      "2026-12-14",
    ],
    [
      "Kiritimati, a day ahead of UTC's evening",
      "Pacific/Kiritimati",
      "2026-12-14T10:00:00Z",
      "2026-12-15",
    ],
    ["Warsaw in summer time, at 22:00 UTC", "Europe/Warsaw", "2026-07-01T22:00:00Z", "2026-07-02"],
    ["across a year, in Auckland", "Pacific/Auckland", "2026-12-31T11:00:00Z", "2027-01-01"],
  ])("%s", (_name, zone, now, expected) => {
    expect(todayIn(zone, new Date(now))).toBe(expected);
  });
});
