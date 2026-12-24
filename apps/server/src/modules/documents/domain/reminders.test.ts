import { describe, expect, it } from "vitest";
import { expiresSoonOrJustExpired } from "./list-order.ts";
import { reminderChoicesOf, reminderDay } from "./reminders.ts";

describe("the day a document reminds on", () => {
  it.each([
    ["2027-05-12", "on-the-day", "2027-05-12"],
    ["2027-01-02", "3-days", "2026-12-30"],
    ["2027-05-12", "2-weeks", "2027-04-28"],
    ["2027-03-31", "1-month", "2027-02-28"],
    ["2027-01-31", "2-months", "2026-11-30"],
  ] as const)("is, for %s and %s, %s", (expiresOn, choice, day) => {
    expect(reminderDay(expiresOn, choice)).toBe(day);
  });
});

it("keeps up to 5 choices in their order, and refuses more or one twice", () => {
  expect(reminderChoicesOf(["1-month", "on-the-day"])).toEqual(["on-the-day", "1-month"]);
  expect(reminderChoicesOf([])).toEqual([]);
  expect(() => reminderChoicesOf(["1-day", "1-day"])).toThrow("none of them twice");
  expect(() =>
    reminderChoicesOf(["1-day", "3-days", "1-week", "2-weeks", "1-month", "2-months"]),
  ).toThrow("up to 5");
});

it("shows a document on the Today card from a month before its date to a month after it", () => {
  const days = ["2027-04-11", "2027-04-12", "2027-06-12", "2027-06-13"];
  expect(days.filter((today) => expiresSoonOrJustExpired("2027-05-12", today))).toEqual([
    "2027-04-12",
    "2027-06-12",
  ]);
});
