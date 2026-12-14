import { describe, expect, it } from "vitest";
import { nextScheduleDate, type RepeatRule } from "./recurrence.ts";

const daily = (interval: number): RepeatRule => ({ unit: "day", interval });
const weekly = (interval: number, weekdays: number[]): RepeatRule => ({
  unit: "week",
  interval,
  weekdays,
});
const monthly = (interval: number, dayOfMonth: number): RepeatRule => ({
  unit: "month",
  interval,
  dayOfMonth,
});
const yearly = (interval: number): RepeatRule => ({ unit: "year", interval });

describe("the next schedule date", () => {
  it.each([
    ["every day, the day after", daily(1), "2026-12-14", "2026-12-14", "2026-12-15"],
    ["every 3 days, on the grid", daily(3), "2026-12-01", "2026-12-01", "2026-12-04"],
    ["every 3 days, between grid days", daily(3), "2026-12-01", "2026-12-05", "2026-12-07"],
    ["every 3 days, across a month", daily(3), "2026-12-30", "2026-12-30", "2027-01-02"],
    ["every 2 days, before the anchor", daily(2), "2026-12-10", "2026-12-06", "2026-12-08"],
  ])("%s", (_name, rule, anchor, after, expected) => {
    expect(nextScheduleDate(rule, anchor, after)).toBe(expected);
  });

  // 2026-12-14 is a Monday.
  it.each([
    ["every week on Monday", weekly(1, [1]), "2026-12-14", "2026-12-14", "2026-12-21"],
    [
      "every week on Mon and Thu, Thu next",
      weekly(1, [1, 4]),
      "2026-12-14",
      "2026-12-14",
      "2026-12-17",
    ],
    [
      "every week on Mon and Thu, Mon next",
      weekly(1, [1, 4]),
      "2026-12-14",
      "2026-12-17",
      "2026-12-21",
    ],
    [
      "every 2 weeks on Mon and Thu, in the week",
      weekly(2, [1, 4]),
      "2026-12-14",
      "2026-12-14",
      "2026-12-17",
    ],
    [
      "every 2 weeks on Mon and Thu, skips a week",
      weekly(2, [1, 4]),
      "2026-12-14",
      "2026-12-17",
      "2026-12-28",
    ],
    [
      "every 2 weeks, done in the off week",
      weekly(2, [1, 4]),
      "2026-12-14",
      "2026-12-23",
      "2026-12-28",
    ],
    [
      "every 2 weeks, anchored midweek on Wed",
      weekly(2, [1]),
      "2026-12-16",
      "2026-12-16",
      "2026-12-28",
    ],
    [
      "every week on Sunday, from a Monday",
      weekly(1, [7]),
      "2026-12-14",
      "2026-12-14",
      "2026-12-20",
    ],
    [
      "every 3 weeks on Fri, across the year",
      weekly(3, [5]),
      "2026-12-14",
      "2026-12-18",
      "2027-01-08",
    ],
  ])("%s", (_name, rule, anchor, after, expected) => {
    expect(nextScheduleDate(rule, anchor, after)).toBe(expected);
  });

  it.each([
    ["every month on the 15th", monthly(1, 15), "2026-12-15", "2026-12-15", "2027-01-15"],
    [
      "every month on the 15th, before it",
      monthly(1, 15),
      "2026-12-15",
      "2027-01-10",
      "2027-01-15",
    ],
    [
      "every month on the 31st, in February",
      monthly(1, 31),
      "2027-01-31",
      "2027-01-31",
      "2027-02-28",
    ],
    [
      "every month on the 31st, in a leap February",
      monthly(1, 31),
      "2028-01-31",
      "2028-01-31",
      "2028-02-29",
    ],
    [
      "every month on the 31st, back to 31 in March",
      monthly(1, 31),
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
    ],
    ["every month on the 31st, in April", monthly(1, 31), "2027-03-31", "2027-03-31", "2027-04-30"],
    ["every 2 months on the 30th", monthly(2, 30), "2026-12-30", "2026-12-30", "2027-02-28"],
    [
      "every 3 months, done in an off month",
      monthly(3, 1),
      "2026-12-01",
      "2027-01-20",
      "2027-03-01",
    ],
    ["every 12 months on the 5th", monthly(12, 5), "2026-12-05", "2026-12-05", "2027-12-05"],
  ])("%s", (_name, rule, anchor, after, expected) => {
    expect(nextScheduleDate(rule, anchor, after)).toBe(expected);
  });

  it.each([
    ["every year", yearly(1), "2026-12-14", "2026-12-14", "2027-12-14"],
    ["every year, 29 February in other years", yearly(1), "2028-02-29", "2028-02-29", "2029-02-28"],
    [
      "every year, 29 February in the next leap year",
      yearly(1),
      "2028-02-29",
      "2031-03-01",
      "2032-02-29",
    ],
    ["every 2 years", yearly(2), "2026-06-01", "2026-06-01", "2028-06-01"],
    ["every 2 years, done in an off year", yearly(2), "2026-06-01", "2027-07-01", "2028-06-01"],
    ["every 4 years from 29 February", yearly(4), "2028-02-29", "2028-02-29", "2032-02-29"],
  ])("%s", (_name, rule, anchor, after, expected) => {
    expect(nextScheduleDate(rule, anchor, after)).toBe(expected);
  });
});
