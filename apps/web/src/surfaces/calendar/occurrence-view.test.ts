import type { CalendarBirthdayItem, CalendarOccurrence } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { memberColoursOf } from "./member-colours.ts";
import { viewEventsOf, wallClockTimeIn } from "./occurrence-view.ts";

const WARSAW = "Europe/Warsaw";
const NEW_YORK = "America/New_York";
const EVENT_ID = "0b7a3c52-4f0e-4a8e-9d55-2f6d6c1e9a10";

const colours = memberColoursOf([
  { id: "ann", colour: "red", customColour: null },
  { id: "bob", colour: "orange", customColour: null },
]);

const turnsLabel = (count: number) => `Turns ${String(count)}`;

const occurrence = (overrides: Partial<CalendarOccurrence> = {}): CalendarOccurrence => ({
  kind: "event",
  eventId: EVENT_ID,
  occurrence: null,
  title: "Swimming",
  place: "",
  placeLink: null,
  category: "other",
  private: false,
  ownerId: "ann",
  participantIds: ["bob"],
  repeats: false,
  allDay: false,
  start: "2026-10-19T18:00",
  end: "2026-10-19T19:00",
  timeZone: WARSAW,
  startsAt: "2026-10-19T16:00:00.000Z",
  endsAt: "2026-10-19T17:00:00.000Z",
  turns: null,
  ...overrides,
});

/** A weekly 18:00 in Warsaw, on the given Monday, at the moment it is there. */
const weekly = (day: string, startsAt: string, endsAt: string): CalendarOccurrence =>
  occurrence({
    occurrence: `${day}T18:00`,
    repeats: true,
    start: `${day}T18:00`,
    end: `${day}T19:00`,
    startsAt,
    endsAt,
  });

describe("the wall clock shown", () => {
  it("is the instant's time in the zone", () => {
    expect(wallClockTimeIn(new Date("2026-12-14T23:30:00Z"), WARSAW)).toBe("2026-12-15T00:30");
    expect(wallClockTimeIn(new Date("2026-12-14T23:30:00Z"), NEW_YORK)).toBe("2026-12-14T18:30");
  });
});

describe("a Warsaw family's weekly event on a New York device", () => {
  // Europe leaves summer time on 25 October, America on 1 November: the gap between the clocks is
  // six hours before, five in the week between, and six again after.
  const occurrences = [
    weekly("2026-10-19", "2026-10-19T16:00:00.000Z", "2026-10-19T17:00:00.000Z"),
    weekly("2026-10-26", "2026-10-26T17:00:00.000Z", "2026-10-26T18:00:00.000Z"),
    weekly("2026-11-02", "2026-11-02T17:00:00.000Z", "2026-11-02T18:00:00.000Z"),
  ];

  it("shows each occurrence on the device's clock across the changes of time", () => {
    const times = viewEventsOf(occurrences, NEW_YORK, colours, turnsLabel).map(({ start, end }) => [
      start,
      end,
    ]);
    expect(times).toEqual([
      ["2026-10-19T12:00", "2026-10-19T13:00"],
      ["2026-10-26T13:00", "2026-10-26T14:00"],
      ["2026-11-02T12:00", "2026-11-02T13:00"],
    ]);
  });

  it("shows them at 18:00 in family time", () => {
    const starts = viewEventsOf(occurrences, WARSAW, colours, turnsLabel).map(({ start }) => start);
    expect(starts).toEqual(["2026-10-19T18:00", "2026-10-26T18:00", "2026-11-02T18:00"]);
  });

  it("opens each at its own occurrence", () => {
    const ids = viewEventsOf(occurrences, NEW_YORK, colours, turnsLabel).map(({ id }) => id);
    expect(ids).toEqual([
      `/calendar/events/${EVENT_ID}?at=2026-10-19T18%3A00`,
      `/calendar/events/${EVENT_ID}?at=2026-10-26T18%3A00`,
      `/calendar/events/${EVENT_ID}?at=2026-11-02T18%3A00`,
    ]);
  });
});

describe("an all-day event", () => {
  const holiday = occurrence({
    allDay: true,
    start: "2026-12-24T00:00",
    end: "2026-12-26T00:00",
    timeZone: null,
    startsAt: null,
    endsAt: null,
  });

  it("keeps its dates in any zone, ending the day after its last", () => {
    for (const zone of [WARSAW, NEW_YORK, "Pacific/Kiritimati"]) {
      const [event] = viewEventsOf([holiday], zone, colours, turnsLabel);
      expect(event).toMatchObject({ allDay: true, start: "2026-12-24", end: "2026-12-27" });
    }
  });
});

describe("what is drawn", () => {
  it("carries the title, the privacy and the colours", () => {
    const [event] = viewEventsOf([occurrence({ private: true })], WARSAW, colours, turnsLabel);
    expect(event).toMatchObject({
      title: "Swimming",
      private: true,
      colour: "orange",
      dots: ["orange"],
    });
  });

  it("marks a Birthday event with a cake, and the age it turns when known", () => {
    const events = viewEventsOf(
      [
        occurrence({ category: "birthday", title: "Grandma", turns: 80 }),
        occurrence({ category: "birthday", title: "Uncle", turns: null }),
      ],
      WARSAW,
      colours,
      turnsLabel,
    );
    expect(events.map(({ title }) => title)).toEqual(["🎂 Grandma · Turns 80", "🎂 Uncle"]);
  });
});

describe("a profile birthday", () => {
  const birthday: CalendarBirthdayItem = {
    kind: "birthday",
    id: "birthday-bob",
    memberId: "bob",
    displayName: "Bob",
    date: "2026-12-24",
    allDay: true,
    start: "2026-12-24",
    end: "2026-12-24",
    turns: 9,
  };

  it("is the member's day in their colour, opening their page", () => {
    for (const zone of [WARSAW, NEW_YORK]) {
      expect(viewEventsOf([birthday], zone, colours, turnsLabel)).toEqual([
        {
          id: "/members/bob",
          title: "🎂 Bob · Turns 9",
          allDay: true,
          start: "2026-12-24",
          end: "2026-12-25",
          colour: "orange",
          dots: ["orange"],
          private: false,
        },
      ]);
    }
  });
});
