import { describe, expect, it } from "vitest";
import {
  birthdayDatesIn,
  parseProfileBirthdayId,
  profileBirthdayId,
  profileBirthdaySeries,
  turnsOn,
} from "./birthdays.ts";

describe("birthdayDatesIn", () => {
  it("gives 29 February in a leap year", () => {
    expect(
      birthdayDatesIn({ day: 29, month: 2 }, { from: "2028-01-01", to: "2028-12-31" }),
    ).toEqual(["2028-02-29"]);
  });

  it("moves 29 February to 28 February in other years", () => {
    expect(
      birthdayDatesIn({ day: 29, month: 2 }, { from: "2026-01-01", to: "2029-12-31" }),
    ).toEqual(["2026-02-28", "2027-02-28", "2028-02-29", "2029-02-28"]);
  });

  it("finds the dates of a range across New Year", () => {
    const range = { from: "2026-12-15", to: "2027-01-15" };
    expect(birthdayDatesIn({ day: 3, month: 1 }, range)).toEqual(["2027-01-03"]);
    expect(birthdayDatesIn({ day: 24, month: 12 }, range)).toEqual(["2026-12-24"]);
    expect(birthdayDatesIn({ day: 1, month: 6 }, range)).toEqual([]);
  });

  it("includes both ends of the range", () => {
    expect(
      birthdayDatesIn({ day: 10, month: 3 }, { from: "2026-03-10", to: "2026-03-10" }),
    ).toEqual(["2026-03-10"]);
  });
});

describe("turnsOn", () => {
  it("gives the age turned on the date", () => {
    expect(turnsOn(1990, "2026-05-01")).toBe(36);
  });

  it("gives null without a year", () => {
    expect(turnsOn(undefined, "2026-05-01")).toBeNull();
    expect(turnsOn(null, "2026-05-01")).toBeNull();
  });

  it("gives null on the year of birth and before it", () => {
    expect(turnsOn(2026, "2026-05-01")).toBeNull();
    expect(turnsOn(2027, "2026-05-01")).toBeNull();
    expect(turnsOn(2025, "2026-05-01")).toBe(1);
  });
});

describe("profile birthday ids", () => {
  it("are stable for the member and read back", () => {
    const id = profileBirthdayId("member-1");
    expect(id).toBe("birthday-member-1");
    expect(parseProfileBirthdayId(id)).toBe("member-1");
  });

  it("aren't any other id", () => {
    expect(parseProfileBirthdayId("6f1c4f7e-0000-4000-8000-000000000000")).toBeUndefined();
    expect(parseProfileBirthdayId("birthday-")).toBeUndefined();
  });
});

describe("profileBirthdaySeries", () => {
  it("gives the members who have a birthday, with the year when known", () => {
    expect(
      profileBirthdaySeries([
        { memberId: "a", displayName: "Ala", birthday: { day: 5, month: 4, year: 2015 } },
        { memberId: "b", displayName: "Bob", birthday: null },
        { memberId: "c", displayName: "Cyd", birthday: { day: 29, month: 2 } },
      ]),
    ).toEqual([
      { id: "birthday-a", memberId: "a", displayName: "Ala", day: 5, month: 4, year: 2015 },
      { id: "birthday-c", memberId: "c", displayName: "Cyd", day: 29, month: 2, year: null },
    ]);
  });
});
