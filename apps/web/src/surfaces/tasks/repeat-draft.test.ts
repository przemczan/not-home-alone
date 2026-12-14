import type { TaskRepeat } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import {
  noRepeat,
  repeatDraftOf,
  repeatOf,
  sameRepeat,
  toggleWeekday,
  withUnit,
} from "./repeat-draft.ts";

const weekly: TaskRepeat = {
  unit: "week",
  interval: 2,
  weekdays: [1, 4],
  ends: { kind: "on", date: "2026-12-31" },
};

describe("the repeat draft", () => {
  it("starts weeks on the due date's weekday and months on its day", () => {
    // 17 December 2026 is a Thursday.
    expect(withUnit(noRepeat, "week", "2026-12-17").weekdays).toEqual([4]);
    expect(withUnit(noRepeat, "month", "2026-12-17").dayOfMonth).toBe("17");
    expect(withUnit(repeatDraftOf(weekly), "", "2026-12-17")).toBe(noRepeat);
  });

  it("keeps the last weekday chosen", () => {
    const thursday = withUnit(noRepeat, "week", "2026-12-17");
    expect(toggleWeekday(thursday, 4)).toBe(thursday);
    expect(toggleWeekday(toggleWeekday(thursday, 1), 4).weekdays).toEqual([1]);
  });

  it("sends the rule it was made from", () => {
    expect(repeatOf(repeatDraftOf(weekly))).toEqual(weekly);
    expect(repeatOf(noRepeat)).toBeNull();
  });

  it("keeps typed numbers within their bounds", () => {
    const draft = {
      ...withUnit(noRepeat, "day", "2026-12-17"),
      interval: "250",
      ends: "after" as const,
      times: "0",
    };
    expect(repeatOf(draft)).toEqual({
      unit: "day",
      interval: 99,
      ends: { kind: "after", times: 1 },
    });
  });

  it("compares rules whatever the order of their weekdays", () => {
    expect(sameRepeat(weekly, { ...weekly, weekdays: [4, 1] })).toBe(true);
    expect(sameRepeat(weekly, { ...weekly, interval: 3 })).toBe(false);
    expect(sameRepeat(null, null)).toBe(true);
    expect(sameRepeat(weekly, null)).toBe(false);
  });
});
