import type { RepeatEnd, TaskRepeat } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { i18n } from "../../shell/i18n.ts";
import { isoWeekdayOf, repeatSummary, weekdayNames } from "./repeat-summary.ts";

const never: RepeatEnd = { kind: "never" };

function summaryIn(language: "en" | "pl", repeat: TaskRepeat): string {
  return repeatSummary(repeat, i18n.getFixedT(language, "tasks"), language);
}

describe("repeatSummary", () => {
  it.each<[TaskRepeat, string]>([
    [{ unit: "day", interval: 1, ends: never }, "Every day"],
    [{ unit: "day", interval: 3, ends: never }, "Every 3 days"],
    [{ unit: "week", interval: 1, weekdays: [3], ends: never }, "Every week on Wed"],
    [
      { unit: "week", interval: 2, weekdays: [4, 1], ends: { kind: "on", date: "2026-12-31" } },
      "Every 2 weeks on Mon, Thu until Dec 31, 2026",
    ],
    [{ unit: "month", interval: 1, dayOfMonth: 15, ends: never }, "Every month on day 15"],
    [
      { unit: "month", interval: 2, dayOfMonth: 31, ends: { kind: "after", times: 5 } },
      "Every 2 months on day 31, 5 times",
    ],
    [{ unit: "year", interval: 1, ends: { kind: "after", times: 1 } }, "Every year, once"],
  ])("says %j in English as %s", (repeat, expected) => {
    expect(summaryIn("en", repeat)).toBe(expected);
  });

  it.each<[TaskRepeat, string]>([
    [{ unit: "day", interval: 1, ends: { kind: "after", times: 1 } }, "Codziennie, 1 raz"],
    [{ unit: "day", interval: 2, ends: never }, "Co 2 dni"],
    [{ unit: "month", interval: 5, dayOfMonth: 1, ends: never }, "Co 5 miesięcy, 1. dnia"],
    [{ unit: "year", interval: 22, ends: { kind: "after", times: 3 } }, "Co 22 lata, 3 razy"],
    [{ unit: "year", interval: 1, ends: { kind: "after", times: 12 } }, "Co roku, 12 razy"],
  ])("says %j in Polish with its plural forms as %s", (repeat, expected) => {
    expect(summaryIn("pl", repeat)).toBe(expected);
  });

  it("names the weekdays as Intl does in the language", () => {
    const [monday = "", , , thursday = ""] = weekdayNames("pl");
    const summary = summaryIn("pl", { unit: "week", interval: 5, weekdays: [4, 1], ends: never });
    expect(summary.startsWith(`Co 5 tygodni: ${monday}`)).toBe(true);
    expect(summary.endsWith(thursday)).toBe(true);
  });
});

describe("weekdayNames", () => {
  it("starts on Monday", () => {
    expect(weekdayNames("en")).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  });
});

describe("isoWeekdayOf", () => {
  it("counts Monday as 1 and Sunday as 7", () => {
    expect(isoWeekdayOf("2026-12-14")).toBe(1);
    expect(isoWeekdayOf("2026-12-17")).toBe(4);
    expect(isoWeekdayOf("2026-12-13")).toBe(7);
  });
});
