import { describe, expect, it } from "vitest";
import { InvalidMemberDetails } from "./errors.ts";
import type { ManagedMember, MemberManager } from "./member.ts";
import {
  checkedBirthday,
  mayManageProfile,
  memberColours,
  nextColour,
  normalizeEmail,
  validBirthday,
  type MemberColour,
} from "./profile.ts";

describe("nextColour", () => {
  it("gives the first family member red", () => {
    expect(nextColour([])).toBe("red");
  });

  it("gives the first colour no member uses", () => {
    expect(nextColour(["red", "orange"])).toBe("yellow");
    expect(nextColour(["orange", "yellow"])).toBe("red");
    expect(nextColour(["red", "yellow", "red"])).toBe("orange");
  });

  it("repeats in order past eight members", () => {
    const eight: MemberColour[] = [...memberColours];
    expect(nextColour(eight)).toBe("red");
    expect(nextColour([...eight, "red"])).toBe("orange");
    expect(nextColour([...eight, "red", "orange", "yellow"])).toBe("green");
  });
});

describe("validBirthday", () => {
  const today = new Date("2026-12-13T10:00:00Z");

  it("takes a day and month, with or without a year", () => {
    expect(validBirthday({ day: 31, month: 12 }, today)).toBe(true);
    expect(validBirthday({ day: 1, month: 1, year: 2015 }, today)).toBe(true);
  });

  it("refuses a day the month doesn't have", () => {
    expect(validBirthday({ day: 31, month: 4 }, today)).toBe(false);
    expect(validBirthday({ day: 30, month: 2 }, today)).toBe(false);
    expect(validBirthday({ day: 0, month: 5 }, today)).toBe(false);
    expect(validBirthday({ day: 1, month: 13 }, today)).toBe(false);
  });

  it("allows 29 February with no year or a leap year only", () => {
    expect(validBirthday({ day: 29, month: 2 }, today)).toBe(true);
    expect(validBirthday({ day: 29, month: 2, year: 2016 }, today)).toBe(true);
    expect(validBirthday({ day: 29, month: 2, year: 2000 }, today)).toBe(true);
    expect(validBirthday({ day: 29, month: 2, year: 2015 }, today)).toBe(false);
    expect(validBirthday({ day: 29, month: 2, year: 1900 }, today)).toBe(false);
  });

  it("refuses a birth in the future or before 1900", () => {
    expect(validBirthday({ day: 13, month: 12, year: 2026 }, today)).toBe(true);
    expect(validBirthday({ day: 14, month: 12, year: 2026 }, today)).toBe(false);
    expect(validBirthday({ day: 1, month: 1, year: 2027 }, today)).toBe(false);
    expect(validBirthday({ day: 1, month: 1, year: 1899 }, today)).toBe(false);
  });

  it("drops an absent year when checked", () => {
    expect(checkedBirthday({ day: 5, month: 6, year: undefined }, today)).toEqual({
      day: 5,
      month: 6,
    });
    expect(() => checkedBirthday({ day: 31, month: 6 }, today)).toThrow(InvalidMemberDetails);
  });
});

describe("normalizeEmail", () => {
  it("trims and lower-cases", () => {
    expect(normalizeEmail("  Ola.K@Example.COM ")).toBe("ola.k@example.com");
  });
});

describe("mayManageProfile", () => {
  const admin: MemberManager = { memberId: "admin", role: "parent", isAdmin: true };
  const parent: MemberManager = { memberId: "parent", role: "parent", isAdmin: false };
  const child: MemberManager = { memberId: "child", role: "child", isAdmin: false };
  const anotherParent: ManagedMember = { id: "another-parent", role: "parent" };
  const anotherChild: ManagedMember = { id: "another-child", role: "child" };

  it("lets every member edit their own profile", () => {
    expect(mayManageProfile(child, { id: "child", role: "child" })).toBe(true);
    expect(mayManageProfile(parent, { id: "parent", role: "parent" })).toBe(true);
  });

  it("lets a Parent edit a Child's and an admin anyone's", () => {
    expect(mayManageProfile(parent, anotherChild)).toBe(true);
    expect(mayManageProfile(admin, anotherParent)).toBe(true);
  });

  it("refuses a Child on anyone else, and a Parent on another Parent", () => {
    expect(mayManageProfile(child, anotherChild)).toBe(false);
    expect(mayManageProfile(child, anotherParent)).toBe(false);
    expect(mayManageProfile(parent, anotherParent)).toBe(false);
  });
});
