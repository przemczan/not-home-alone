import { describe, expect, it } from "vitest";
import { dayIn, monthsFrom } from "./calendar-day.ts";
import { inListOrder } from "./list-order.ts";

const listed = (title: string, expiresOn: string | null) => ({ id: title, title, expiresOn });

describe("inListOrder", () => {
  it("lists what expires next, then those without a date, then those expired for over a month", () => {
    const ordered = inListOrder(
      [
        listed("Expired in May", "2026-05-01"),
        listed("Żelazko", null),
        listed("Passport", "2027-01-19"),
        listed("Valid for good", "9999-12-31"),
        listed("Expired a month ago", "2026-11-24"),
        listed("Expired in July", "2026-07-01"),
        listed("Łódka", null),
        listed("Expired over a month ago", "2026-11-23"),
        listed("Today", "2026-12-24"),
        listed("Mapa", null),
      ],
      "2026-12-24",
      "pl",
    );
    expect(ordered.map(({ title }) => title)).toEqual([
      "Expired a month ago",
      "Today",
      "Passport",
      "Valid for good",
      "Łódka",
      "Mapa",
      "Żelazko",
      "Expired over a month ago",
      "Expired in July",
      "Expired in May",
    ]);
  });
});

describe("calendar days", () => {
  it.each([
    ["2026-03-31", -1, "2026-02-28"],
    ["2027-12-31", 2, "2028-02-29"],
    ["2026-01-15", -1, "2025-12-15"],
  ])("takes %s by %i months to %s", (day, months, expected) => {
    expect(monthsFrom(day, months)).toBe(expected);
  });

  it("reads the day in the member's time zone", () => {
    const lateEvening = new Date("2026-12-24T23:30:00Z");
    expect(dayIn("Europe/Warsaw", lateEvening)).toBe("2026-12-25");
    expect(dayIn("America/New_York", lateEvening)).toBe("2026-12-24");
  });
});
