import { describe, expect, it } from "vitest";
import { InvalidRepeat } from "./errors.ts";
import {
  newSeries,
  nextCopyDue,
  reruled,
  sameRepeat,
  withCopyMade,
  withCopyTakenBack,
  type Repeat,
  type Series,
} from "./series.ts";

const at = new Date("2026-12-14T09:00:00Z");
const ids = { id: "series", familyId: "family", ownerId: "owner" };

const never = { kind: "never" } as const;

function series(repeat: Repeat, anchorDate: string, copiesMade = 1): Series {
  return { ...newSeries(ids, repeat, anchorDate, at), copiesMade };
}

describe("the next copy's due date", () => {
  it.each([
    // Done on the day: the next schedule date after the due date.
    [
      "daily, done on time",
      { unit: "day", interval: 1, ends: never },
      "2026-12-14",
      "2026-12-14",
      "2026-12-14",
      "2026-12-15",
    ],
    // Done late: counted from today, so no overdue copies are left behind.
    [
      "daily, done three days late",
      { unit: "day", interval: 1, ends: never },
      "2026-12-14",
      "2026-12-14",
      "2026-12-17",
      "2026-12-18",
    ],
    [
      "every 2 days, done late, on the grid",
      { unit: "day", interval: 2, ends: never },
      "2026-12-14",
      "2026-12-14",
      "2026-12-17",
      "2026-12-18",
    ],
    // Done early: counted from the due date, so the next one isn't brought forward.
    [
      "weekly, done early",
      { unit: "week", interval: 1, weekdays: [1], ends: never },
      "2026-12-14",
      "2026-12-14",
      "2026-12-10",
      "2026-12-21",
    ],
    [
      "every 2 weeks on Mon and Thu, done late",
      { unit: "week", interval: 2, weekdays: [1, 4], ends: never },
      "2026-12-14",
      "2026-12-17",
      "2026-12-24",
      "2026-12-28",
    ],
    [
      "monthly, done late into the next month",
      { unit: "month", interval: 1, dayOfMonth: 10, ends: never },
      "2026-12-10",
      "2026-12-10",
      "2027-01-12",
      "2027-02-10",
    ],
    [
      "yearly, done early",
      { unit: "year", interval: 1, ends: never },
      "2026-12-14",
      "2026-12-14",
      "2026-11-01",
      "2027-12-14",
    ],
  ] satisfies [string, Repeat, string, string, string, string][])(
    "%s",
    (_name, repeat, anchor, currentDue, today, expected) => {
      expect(nextCopyDue(series(repeat, anchor), currentDue, today)).toBe(expected);
    },
  );

  it("is that of a weekly series' first copy off its weekdays too", () => {
    // 2026-12-16 is a Wednesday; the series is on Mondays.
    const weekly = series({ unit: "week", interval: 1, weekdays: [1], ends: never }, "2026-12-16");
    expect(nextCopyDue(weekly, "2026-12-16", "2026-12-16")).toBe("2026-12-21");
  });

  describe("by how the series ends", () => {
    it("never ends", () => {
      const daily = series({ unit: "day", interval: 1, ends: never }, "2026-12-14", 500);
      expect(nextCopyDue(daily, "2030-01-01", "2030-01-01")).toBe("2030-01-02");
    });

    it("ends on a date: a copy may be due on it, never after it", () => {
      const repeat: Repeat = { unit: "day", interval: 1, ends: { kind: "on", date: "2026-12-16" } };
      const daily = series(repeat, "2026-12-14");
      expect(nextCopyDue(daily, "2026-12-15", "2026-12-15")).toBe("2026-12-16");
      expect(nextCopyDue(daily, "2026-12-16", "2026-12-16")).toBeNull();
      expect(nextCopyDue(daily, "2026-12-14", "2026-12-20")).toBeNull();
    });

    it("ends after N times, the first copy counted", () => {
      const repeat: Repeat = { unit: "day", interval: 1, ends: { kind: "after", times: 3 } };
      expect(nextCopyDue(series(repeat, "2026-12-14", 2), "2026-12-15", "2026-12-15")).toBe(
        "2026-12-16",
      );
      expect(nextCopyDue(series(repeat, "2026-12-14", 3), "2026-12-16", "2026-12-16")).toBeNull();
    });

    it("ends after one time with no next copy at all", () => {
      const repeat: Repeat = {
        unit: "week",
        interval: 1,
        weekdays: [1],
        ends: { kind: "after", times: 1 },
      };
      expect(nextCopyDue(series(repeat, "2026-12-14"), "2026-12-14", "2026-12-14")).toBeNull();
    });
  });
});

describe("a new series", () => {
  it("is anchored at the first copy's due date, which counts as made", () => {
    const made = newSeries(ids, { unit: "day", interval: 2, ends: never }, "2026-12-14", at);
    expect(made).toEqual({
      ...ids,
      repeat: { unit: "day", interval: 2, ends: never },
      anchorDate: "2026-12-14",
      copiesMade: 1,
      createdAt: at,
      updatedAt: at,
    });
  });

  it("keeps a weekly rule's weekdays in order, each once", () => {
    const made = newSeries(
      ids,
      { unit: "week", interval: 1, weekdays: [4, 1, 4], ends: never },
      "2026-12-14",
      at,
    );
    expect(made.repeat).toEqual({ unit: "week", interval: 1, weekdays: [1, 4], ends: never });
  });

  it.each([
    ["with no due date", { unit: "day", interval: 1, ends: never }, null],
    [
      "weekly with no weekday",
      { unit: "week", interval: 1, weekdays: [], ends: never },
      "2026-12-14",
    ],
    [
      "ending before the due date",
      { unit: "day", interval: 1, ends: { kind: "on", date: "2026-12-13" } },
      "2026-12-14",
    ],
    ["every 0 days", { unit: "day", interval: 0, ends: never }, "2026-12-14"],
    [
      "every 100 months",
      { unit: "month", interval: 100, dayOfMonth: 1, ends: never },
      "2026-12-14",
    ],
    [
      "on day 32 of the month",
      { unit: "month", interval: 1, dayOfMonth: 32, ends: never },
      "2026-12-14",
    ],
    ["on weekday 8", { unit: "week", interval: 1, weekdays: [8], ends: never }, "2026-12-14"],
    [
      "ending after 0 times",
      { unit: "day", interval: 1, ends: { kind: "after", times: 0 } },
      "2026-12-14",
    ],
    [
      "ending after 1000 times",
      { unit: "day", interval: 1, ends: { kind: "after", times: 1000 } },
      "2026-12-14",
    ],
  ] satisfies [string, Repeat, string | null][])("is refused %s", (_name, repeat, dueDate) => {
    expect(() => newSeries(ids, repeat, dueDate, at)).toThrow(InvalidRepeat);
  });

  it("may end on its due date", () => {
    const repeat: Repeat = { unit: "day", interval: 1, ends: { kind: "on", date: "2026-12-14" } };
    expect(newSeries(ids, repeat, "2026-12-14", at).anchorDate).toBe("2026-12-14");
  });
});

describe("a series' count and rule", () => {
  it("counts copies made and taken back, never below the anchor's own", () => {
    const made = series({ unit: "day", interval: 1, ends: never }, "2026-12-14");
    const later = new Date("2026-12-15T09:00:00Z");
    expect(withCopyMade(made, later)).toMatchObject({ copiesMade: 2, updatedAt: later });
    expect(withCopyTakenBack(withCopyMade(made, later), later).copiesMade).toBe(1);
    expect(withCopyTakenBack(made, later).copiesMade).toBe(1);
  });

  it("starts again at the copy whose edit changes the rule", () => {
    const made = series(
      { unit: "day", interval: 1, ends: { kind: "after", times: 5 } },
      "2026-12-14",
      4,
    );
    const later = new Date("2026-12-20T09:00:00Z");
    const changed = reruled(
      made,
      { unit: "week", interval: 1, weekdays: [3], ends: never },
      "2026-12-18",
      later,
    );
    expect(changed).toMatchObject({ anchorDate: "2026-12-18", copiesMade: 1, updatedAt: later });
    expect(nextCopyDue(changed, "2026-12-18", "2026-12-18")).toBe("2026-12-23");
  });

  it("tells the same repeat whatever the order of its weekdays", () => {
    const a: Repeat = { unit: "week", interval: 2, weekdays: [1, 4], ends: never };
    const b: Repeat = { unit: "week", interval: 2, weekdays: [4, 1], ends: never };
    expect(sameRepeat(a, b)).toBe(true);
    expect(sameRepeat(a, { ...b, interval: 3 })).toBe(false);
    expect(sameRepeat(a, { ...a, ends: { kind: "after", times: 2 } })).toBe(false);
  });
});
