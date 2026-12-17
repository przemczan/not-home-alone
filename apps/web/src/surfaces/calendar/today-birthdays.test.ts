import type { UpcomingBirthday } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { birthdayWeekFrom, nearestBirthdays } from "./today-birthdays.ts";

const birthday = (title: string, date: string): UpcomingBirthday => ({
  source: "event",
  eventId: "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081",
  occurrence: date,
  title,
  date,
  turns: null,
});

describe("birthdayWeekFrom", () => {
  it("covers today and the 6 days after it", () => {
    expect(birthdayWeekFrom("2026-12-14")).toEqual({ from: "2026-12-14", to: "2026-12-20" });
  });

  it("runs on into the next month and year", () => {
    expect(birthdayWeekFrom("2026-12-28")).toEqual({ from: "2026-12-28", to: "2027-01-03" });
  });

  it("counts the 29th of February in a leap year", () => {
    expect(birthdayWeekFrom("2028-02-25")).toEqual({ from: "2028-02-25", to: "2028-03-02" });
  });
});

describe("nearestBirthdays", () => {
  it("keeps the first 3, in the order given", () => {
    const week = [
      birthday("Ada", "2026-12-14"),
      birthday("Bea", "2026-12-15"),
      birthday("Cy", "2026-12-15"),
      birthday("Dot", "2026-12-18"),
    ];
    expect(nearestBirthdays(week)).toEqual([week[0], week[1], week[2]]);
  });

  it("keeps fewer as they are, and none as none", () => {
    const two = [birthday("Ada", "2026-12-14"), birthday("Bea", "2026-12-16")];
    expect(nearestBirthdays(two)).toEqual(two);
    expect(nearestBirthdays([])).toEqual([]);
  });
});
