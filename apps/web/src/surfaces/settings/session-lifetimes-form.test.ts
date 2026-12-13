import { describe, expect, it } from "vitest";
import {
  checkedLifetimes,
  checkLifetimes,
  daysInputValue,
  hoursAndMinutesInputValues,
  parseDays,
  parseHoursAndMinutes,
} from "./session-lifetimes-form.ts";

const defaults = {
  ownIdleMinutes: 43_200,
  ownMaxMinutes: 259_200,
  sharedIdleMinutes: 60,
  sharedMaxMinutes: 720,
};

describe("the days fields", () => {
  it("reads whole days and two decimals at most, after a dot or a comma", () => {
    expect(parseDays("30")).toBe(43_200);
    expect(parseDays(" 0.5 ")).toBe(720);
    expect(parseDays("0,25")).toBe(360);
    expect(parseDays("1.125")).toBeUndefined();
    expect(parseDays("")).toBeUndefined();
    expect(parseDays("-1")).toBeUndefined();
  });

  it("shows minutes as days in the language's decimal mark", () => {
    expect(daysInputValue(259_200, "en")).toBe("180");
    expect(daysInputValue(720, "pl")).toBe("0,5");
  });
});

describe("the hours and minutes fields", () => {
  it("reads whole hours and minutes, an empty one as zero", () => {
    expect(parseHoursAndMinutes("12", "0")).toBe(720);
    expect(parseHoursAndMinutes("", "45")).toBe(45);
    expect(parseHoursAndMinutes("1.5", "0")).toBeUndefined();
  });

  it("shows minutes as hours and minutes", () => {
    expect(hoursAndMinutesInputValues(90)).toEqual({ hours: "1", minutes: "30" });
  });
});

describe("checkLifetimes", () => {
  it("passes the defaults", () => {
    expect(checkedLifetimes(checkLifetimes(defaults))).toEqual(defaults);
  });

  it("keeps an at-most limit at least its unused one", () => {
    const checks = checkLifetimes({ ...defaults, ownMaxMinutes: 1440 });
    expect(checks.ownMaxMinutes).toEqual({
      problem: "outOfRange",
      bounds: { min: 43_200, max: 3650 * 1440 },
    });
    expect(checkedLifetimes(checks)).toBeUndefined();
  });

  it("keeps each shared value no longer than the own one", () => {
    const checks = checkLifetimes({
      ownIdleMinutes: 120,
      ownMaxMinutes: 240,
      sharedIdleMinutes: 180,
      sharedMaxMinutes: 300,
    });
    expect(checks.sharedIdleMinutes).toEqual({
      problem: "outOfRange",
      bounds: { min: 5, max: 120 },
    });
    expect(checks.sharedMaxMinutes).toEqual({
      problem: "outOfRange",
      bounds: { min: 180, max: 240 },
    });
  });

  it("says a field that doesn't read as a number", () => {
    expect(checkLifetimes({ ...defaults, sharedIdleMinutes: undefined }).sharedIdleMinutes).toEqual(
      {
        problem: "notANumber",
      },
    );
  });
});
