import { describe, expect, it } from "vitest";
import { calendarViewHref, pickedMembersOf, validateCalendarSearch } from "./calendar-search.ts";

describe("reading the calendar's address", () => {
  it("leaves everything out of an empty one", () => {
    expect(validateCalendarSearch({})).toEqual({});
  });

  it("reads the view, the date, the members and mine", () => {
    expect(
      validateCalendarSearch({ view: "week", date: "2026-12-14", members: "ann,bob", mine: 1 }),
    ).toEqual({ view: "week", date: "2026-12-14", members: "ann,bob", mine: 1 });
  });

  it("drops an unreadable part and keeps the rest", () => {
    expect(validateCalendarSearch({ view: "year", date: "2026-12-14" })).toEqual({
      date: "2026-12-14",
    });
    expect(validateCalendarSearch({ view: "day", date: "2026-02-30" })).toEqual({ view: "day" });
    expect(validateCalendarSearch({ date: "14.12.2026", mine: 0 })).toEqual({});
  });

  it("takes mine however the router hands it over", () => {
    for (const mine of [1, "1", true]) {
      expect(validateCalendarSearch({ mine })).toEqual({ mine: 1 });
    }
  });

  it("tidies the members, leaving none out", () => {
    expect(validateCalendarSearch({ members: ",ann,,bob," })).toEqual({ members: "ann,bob" });
    expect(validateCalendarSearch({ members: "," })).toEqual({});
    expect(pickedMembersOf({ members: "ann,bob" })).toEqual(["ann", "bob"]);
    expect(pickedMembersOf({})).toEqual([]);
  });
});

describe("writing the calendar's address", () => {
  it("is the bare screen with nothing to say", () => {
    expect(calendarViewHref({})).toBe("/calendar");
    expect(calendarViewHref({ members: "" })).toBe("/calendar");
  });

  it("writes every part that is set", () => {
    expect(
      calendarViewHref({ view: "week", date: "2026-12-14", members: "ann,bob", mine: 1 }),
    ).toBe("/calendar?view=week&date=2026-12-14&members=ann%2Cbob&mine=1");
  });

  it("reads back as it was written", () => {
    const search = { view: "list", date: "2026-01-31", members: "ann", mine: 1 } as const;
    const query = new URL(calendarViewHref(search), "https://family.test").searchParams;
    expect(validateCalendarSearch(Object.fromEntries(query))).toEqual(search);
  });
});
