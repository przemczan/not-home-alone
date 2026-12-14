import { describe, expect, it } from "vitest";
import { stepDate, viewTitle, weekStart } from "./view-dates.ts";

describe("moving through the views", () => {
  it("steps by a day, a week or a month", () => {
    expect(stepDate("day", "2026-12-31", 1)).toBe("2027-01-01");
    expect(stepDate("week", "2026-12-14", -1)).toBe("2026-12-07");
    expect(stepDate("month", "2026-01-31", 1)).toBe("2026-02-28");
    expect(stepDate("list", "2026-03-15", -3)).toBe("2025-12-15");
  });

  it("starts weeks on Monday", () => {
    expect(weekStart("2026-12-14")).toBe("2026-12-14");
    expect(weekStart("2026-12-16")).toBe("2026-12-14");
    expect(weekStart("2026-12-20")).toBe("2026-12-14");
  });
});

describe("the view's heading", () => {
  it("names the day, the week from Monday, or the month", () => {
    expect(viewTitle("day", "2026-12-16", "en")).toBe("Wednesday, December 16, 2026");
    // Intl puts thin spaces around the range's dash.
    expect(viewTitle("week", "2026-12-16", "en")).toMatch(/^Dec 14\s–\s20, 2026$/u);
    expect(viewTitle("month", "2026-12-16", "en")).toBe("December 2026");
    expect(viewTitle("list", "2026-12-16", "pl")).toBe("grudzień 2026");
  });
});
