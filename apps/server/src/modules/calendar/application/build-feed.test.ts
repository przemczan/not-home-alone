import ICAL from "ical.js";
import { describe, expect, it } from "vitest";
import type { CalendarEvent, ChangedOccurrence, EventSeries, Repeat } from "../domain/event.ts";
import { unfoldLines } from "../domain/ical-writer.ts";
import type { Member } from "../ports/members.ts";
import { buildFeed, type FeedRequest, type FeedSources } from "./build-feed.ts";

const NOW = new Date("2026-12-14T12:00:00Z");
const HOST = "home.example";
const ME = "member-me";
const OTHER = "member-other";

function event(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: "event-1",
    familyId: "family-1",
    ownerId: OTHER,
    private: false,
    title: "Swimming",
    description: "",
    place: "",
    placeLink: null,
    category: "sport",
    allDay: false,
    startLocal: "2026-11-02T17:00",
    endLocal: "2026-11-02T18:00",
    timeZone: "Europe/Warsaw",
    participantIds: [ME],
    repeat: null,
    birthYear: null,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-10-01T08:30:00Z"),
    ...overrides,
  };
}

function series(
  overrides: Partial<CalendarEvent> = {},
  extra: Partial<Omit<EventSeries, "event">> = {},
): EventSeries {
  return { event: event(overrides), changedOccurrences: [], exclusions: [], ...extra };
}

function changed(
  originalStart: string,
  overrides: Partial<ChangedOccurrence> = {},
): ChangedOccurrence {
  return {
    ...event(),
    id: `changed-${originalStart}`,
    seriesId: "event-1",
    originalStart,
    startLocal: originalStart.replace("T17:00", "T19:00"),
    endLocal: originalStart.replace("T17:00", "T20:00"),
    updatedAt: new Date("2026-11-20T10:00:00Z"),
    ...overrides,
  };
}

function weekly(ends: Repeat["ends"] = { kind: "never" }): Repeat {
  return { unit: "week", interval: 1, weekdays: [1], ends };
}

function member(memberId: string, overrides: Partial<Member> = {}): Member {
  return {
    memberId,
    displayName: "Ala",
    role: "child",
    disabled: false,
    birthday: null,
    ...overrides,
  };
}

function sourcesOf(all: readonly EventSeries[], members: readonly Member[] = []): FeedSources {
  return {
    events: {
      seenFrom: (familyId, viewerId, from) => {
        expect({ familyId, viewerId, from }).toEqual({
          familyId: "family-1",
          viewerId: ME,
          from: new Date("2025-12-14T12:00:00Z"),
        });
        return [...all];
      },
    },
    members: { list: () => members },
    placeLinks: { availableTitle: () => undefined },
  };
}

function request(overrides: Partial<FeedRequest> = {}): FeedRequest {
  return {
    familyId: "family-1",
    memberId: ME,
    role: "child",
    onlyTakingPart: false,
    calendarName: "Family, home",
    host: HOST,
    now: NOW,
    ...overrides,
  };
}

/** Builds the feed and reads it back with ical.js, which throws on a feed it can't parse. */
function built(all: readonly EventSeries[], members: readonly Member[] = [], options = {}) {
  const feed = buildFeed(sourcesOf(all, members), request(options));
  const calendar = new ICAL.Component(ICAL.parse(feed.body));
  return {
    feed,
    calendar,
    lines: unfoldLines(feed.body),
    events: calendar.getAllSubcomponents("vevent"),
  };
}

/** The VEVENTs' content lines, unfolded, by UID and RECURRENCE-ID. */
function eventLines(body: string): Map<string, string[]> {
  const found = new Map<string, string[]>();
  let current: string[] | undefined;
  for (const line of unfoldLines(body)) {
    if (line === "BEGIN:VEVENT") current = [];
    else if (line === "END:VEVENT" && current !== undefined) {
      const uid = current.find((one) => one.startsWith("UID:")) ?? "";
      const recurrence = current.find((one) => one.startsWith("RECURRENCE-ID")) ?? "";
      found.set(`${uid} ${recurrence}`.trim(), current);
      current = undefined;
    } else current?.push(line);
  }
  return found;
}

function uids(events: readonly ICAL.Component[]): string[] {
  return events.map((one) => String(one.getFirstPropertyValue("uid")));
}

describe("buildFeed", () => {
  it("writes the calendar's header, CRLF line ends and lines of at most 75 octets", () => {
    const { feed, calendar, lines } = built([series()]);
    expect(lines.slice(0, 8)).toEqual([
      "BEGIN:VCALENDAR",
      "PRODID:-//NotHomeAlone//Calendar//EN",
      "VERSION:2.0",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "X-WR-CALNAME:Family\\, home",
      "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
      "X-PUBLISHED-TTL:PT1H",
    ]);
    expect(calendar.getFirstProperty("x-wr-calname")).not.toBeNull();
    expect(feed.body.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(feed.body.replaceAll("\r\n", "")).not.toMatch(/[\r\n]/u);
    expect(feed.body.split("\r\n").every((line) => Buffer.byteLength(line, "utf8") <= 75)).toBe(
      true,
    );
  });

  it("writes an event's fields, its times in its zone and stamps from its last change", () => {
    const { events } = built([
      series({
        description: "Bring a towel,\nand goggles; please",
        place: "Pool",
        category: "sport",
      }),
    ]);
    const [one] = events;
    expect(one?.getFirstPropertyValue("uid")).toBe("event-1@home.example");
    expect(one?.getFirstPropertyValue("summary")).toBe("Swimming");
    expect(one?.getFirstPropertyValue("description")).toBe("Bring a towel,\nand goggles; please");
    expect(one?.getFirstPropertyValue("location")).toBe("Pool");
    expect(one?.getFirstPropertyValue("categories")).toBe("sport");
    expect(one?.getFirstProperty("dtstart")?.getParameter("tzid")).toBe("Europe/Warsaw");
    expect(String(one?.getFirstPropertyValue("dtstart"))).toBe("2026-11-02T17:00:00");
    expect(String(one?.getFirstPropertyValue("dtend"))).toBe("2026-11-02T18:00:00");
    expect(String(one?.getFirstPropertyValue("dtstamp"))).toBe("2026-10-01T08:30:00Z");
    expect(String(one?.getFirstPropertyValue("last-modified"))).toBe("2026-10-01T08:30:00Z");
    expect(one?.hasProperty("class")).toBe(false);
  });

  it("leaves out an empty description and place", () => {
    const { events } = built([series()]);
    expect(events[0]?.hasProperty("description")).toBe(false);
    expect(events[0]?.hasProperty("location")).toBe(false);
  });

  it("writes a place link's title as LOCATION while the feed's member opens it, each item resolved once", () => {
    const asked: string[] = [];
    const sources: FeedSources = {
      ...sourcesOf([
        series({ placeLink: { module: "places", itemId: "pool" } }),
        series({ id: "event-2", placeLink: { module: "places", itemId: "pool" } }),
        series({ id: "event-3", placeLink: { module: "places", itemId: "gone" } }),
      ]),
      placeLinks: {
        availableTitle: (reader, link) => {
          expect(reader).toEqual({ memberId: ME, role: "child", isAdmin: false });
          asked.push(link.itemId);
          return link.itemId === "pool" ? "Pool" : undefined;
        },
      },
    };
    const body = buildFeed(sources, request()).body;
    const places = [...eventLines(body).values()].map(
      (lines) => lines.find((line) => line.startsWith("LOCATION")) ?? "",
    );
    expect(places.toSorted()).toEqual(["", "LOCATION:Pool", "LOCATION:Pool"]);
    expect(asked.toSorted()).toEqual(["gone", "pool"]);
  });

  it("ends an all-day event the day after its last day", () => {
    const { feed, events } = built([
      series({ allDay: true, startLocal: "2026-12-24", endLocal: "2026-12-26", timeZone: null }),
    ]);
    const lines = eventLines(feed.body).get("UID:event-1@home.example") ?? [];
    expect(lines).toContain("DTSTART;VALUE=DATE:20261224");
    expect(lines).toContain("DTEND;VALUE=DATE:20261227");
    expect(events[0]?.getFirstPropertyValue("dtend")?.toString()).toBe("2026-12-27");
    expect(feed.zonesWithoutBlock).toEqual([]);
    expect(feed.body).not.toContain("BEGIN:VTIMEZONE");
  });

  it("writes a series' RRULE, its recent deletions as EXDATEs and its changes as RECURRENCE-IDs", () => {
    const { feed, events } = built([
      series(
        { startLocal: "2025-06-02T17:00", endLocal: "2025-06-02T18:00", repeat: weekly() },
        {
          exclusions: ["2026-11-09T17:00", "2025-06-09T17:00"],
          changedOccurrences: [changed("2026-11-16T17:00"), changed("2025-06-16T17:00")],
        },
      ),
    ]);
    const byKey = eventLines(feed.body);
    expect([...byKey.keys()]).toEqual([
      "UID:event-1@home.example",
      "UID:event-1@home.example RECURRENCE-ID;TZID=Europe/Warsaw:20261116T170000",
    ]);
    const seriesLines = byKey.get("UID:event-1@home.example") ?? [];
    expect(seriesLines).toContain("RRULE:FREQ=WEEKLY;BYDAY=MO;WKST=MO");
    expect(seriesLines.filter((line) => line.startsWith("EXDATE"))).toEqual([
      "EXDATE;TZID=Europe/Warsaw:20261109T170000",
    ]);
    const change = events.find((one) => one.hasProperty("recurrence-id"));
    expect(change?.getFirstPropertyValue("uid")).toBe("event-1@home.example");
    expect(String(change?.getFirstPropertyValue("dtstart"))).toBe("2026-11-16T19:00:00");
    expect(String(change?.getFirstPropertyValue("dtstamp"))).toBe("2026-11-20T10:00:00Z");
  });

  it("writes an all-day series' EXDATE and RECURRENCE-ID as days", () => {
    const { feed } = built([
      series(
        {
          allDay: true,
          startLocal: "2026-01-05",
          endLocal: "2026-01-05",
          timeZone: null,
          repeat: weekly(),
        },
        {
          exclusions: ["2026-11-02"],
          changedOccurrences: [
            changed("2026-11-09", {
              allDay: true,
              startLocal: "2026-11-10",
              endLocal: "2026-11-10",
              timeZone: null,
            }),
          ],
        },
      ),
    ]);
    const byKey = eventLines(feed.body);
    expect(byKey.get("UID:event-1@home.example")).toContain("EXDATE;VALUE=DATE:20261102");
    expect(byKey.get("UID:event-1@home.example RECURRENCE-ID;VALUE=DATE:20261109")).toContain(
      "DTSTART;VALUE=DATE:20261110",
    );
  });

  it("leaves out what ended more than a year ago, and keeps a repeat that never ends", () => {
    const { events } = built([
      series({ id: "old-one", startLocal: "2025-06-02T17:00", endLocal: "2025-06-02T18:00" }),
      series({
        id: "old-series",
        startLocal: "2024-06-03T17:00",
        endLocal: "2024-06-03T18:00",
        repeat: weekly({ kind: "on", date: "2025-12-01" }),
      }),
      series({
        id: "recent-series",
        startLocal: "2024-06-03T17:00",
        endLocal: "2024-06-03T18:00",
        repeat: weekly({ kind: "on", date: "2025-12-15" }),
      }),
      series({
        id: "open-ended",
        startLocal: "2020-01-06T17:00",
        endLocal: "2020-01-06T18:00",
        repeat: weekly(),
      }),
      series({
        id: "all-day-ended",
        allDay: true,
        startLocal: "2025-12-12",
        endLocal: "2025-12-13",
        timeZone: null,
      }),
      series({
        id: "all-day-last-day",
        allDay: true,
        startLocal: "2025-12-14",
        endLocal: "2025-12-14",
        timeZone: null,
      }),
    ]);
    expect(uids(events)).toEqual([
      "all-day-last-day@home.example",
      "open-ended@home.example",
      "recent-series@home.example",
    ]);
  });

  it("leaves out a series every occurrence of which was deleted", () => {
    const { events } = built([
      series({ repeat: weekly({ kind: "after", times: 1 }) }, { exclusions: ["2026-11-02T17:00"] }),
    ]);
    expect(events).toEqual([]);
  });

  it("marks a private event and its changed occurrences private", () => {
    const { events } = built([
      series(
        { private: true, ownerId: ME, repeat: weekly() },
        { changedOccurrences: [changed("2026-11-09T17:00")] },
      ),
    ]);
    expect(events).toHaveLength(2);
    expect(events.map((one) => one.getFirstPropertyValue("class"))).toEqual(["PRIVATE", "PRIVATE"]);
  });

  it("leaves out comments, reminders and who takes part", () => {
    const { feed } = built([series({ participantIds: [ME, OTHER] })]);
    expect(feed.body).not.toMatch(/VALARM|ATTENDEE|ORGANIZER|COMMENT/u);
  });

  it("writes one VTIMEZONE per zone the times name, and reports a zone the library lacks", () => {
    const { feed, calendar } = built([
      series({ id: "a" }),
      series({ id: "b", startLocal: "2026-12-01T10:00", endLocal: "2026-12-01T11:00" }),
      series(
        { id: "c", timeZone: "America/New_York", repeat: weekly() },
        {
          changedOccurrences: [
            changed("2026-11-09T17:00", { seriesId: "c", timeZone: "Asia/Tokyo" }),
          ],
        },
      ),
      series({ id: "d", timeZone: "Nowhere/Atlantis" }),
    ]);
    const zones = calendar
      .getAllSubcomponents("vtimezone")
      .map((zone) => zone.getFirstPropertyValue("tzid"));
    expect(zones).toEqual(["America/New_York", "Asia/Tokyo", "Europe/Warsaw"]);
    expect(feed.zonesWithoutBlock).toEqual(["Nowhere/Atlantis"]);
    expect(feed.body).toContain("DTSTART;TZID=Nowhere/Atlantis:20261102T170000");
  });

  it("places the VTIMEZONEs before the events", () => {
    const { lines } = built([series()]);
    expect(lines.indexOf("END:VTIMEZONE")).toBeLessThan(lines.indexOf("BEGIN:VEVENT"));
  });

  it("reads the events' times in their zone through the VTIMEZONE", () => {
    const { calendar, events } = built([series()]);
    for (const zone of calendar.getAllSubcomponents("vtimezone")) {
      ICAL.TimezoneService.register(zone);
    }
    const start = events[0]?.getFirstPropertyValue("dtstart");
    expect(start instanceof ICAL.Time ? start.toJSDate().toISOString() : "").toBe(
      "2026-11-02T16:00:00.000Z",
    );
  });

  it("writes the same body for the same data, whatever the order it was read in", () => {
    const all = [
      series({ id: "b" }),
      series(
        { id: "a", repeat: weekly() },
        {
          exclusions: ["2026-11-23T17:00", "2026-11-09T17:00"],
          changedOccurrences: [
            changed("2026-11-30T17:00", { seriesId: "a" }),
            changed("2026-11-16T17:00", { seriesId: "a" }),
          ],
        },
      ),
    ];
    const members = [
      member("m2", { displayName: "Bob", birthday: { day: 1, month: 5 } }),
      member("m1", { displayName: "Ala", birthday: { day: 2, month: 6 } }),
    ];
    const first = built(all, members).feed.body;
    const reordered = built(
      all.toReversed().map((one) => ({
        ...one,
        exclusions: one.exclusions.toReversed(),
        changedOccurrences: one.changedOccurrences.toReversed(),
      })),
      members.toReversed(),
    ).feed.body;
    expect(reordered).toBe(first);
    expect(uids(built(all, members).events)).toEqual([
      "a@home.example",
      "a@home.example",
      "a@home.example",
      "b@home.example",
      "birthday-m1@home.example",
      "birthday-m2@home.example",
    ]);
  });

  describe("profile birthdays", () => {
    it("are yearly all-day events from the year of birth, stamped with a fixed time", () => {
      const { feed, events } = built(
        [],
        [member("m1", { displayName: "Ala", birthday: { day: 5, month: 4, year: 2015 } })],
      );
      const lines = eventLines(feed.body).get("UID:birthday-m1@home.example");
      expect(lines).toEqual([
        "UID:birthday-m1@home.example",
        "DTSTAMP:19700101T000000Z",
        "DTSTART;VALUE=DATE:20150405",
        "DTEND;VALUE=DATE:20150406",
        "RRULE:FREQ=YEARLY;BYMONTH=4;BYMONTHDAY=5",
        "SUMMARY:Ala's birthday",
        "CATEGORIES:birthday",
      ]);
      expect(events).toHaveLength(1);
    });

    it("start in a leap year for 29 February, falling on 28 February in other years", () => {
      const { feed, events } = built(
        [],
        [member("m1", { displayName: "Cyd", birthday: { day: 29, month: 2 } })],
      );
      const lines = eventLines(feed.body).get("UID:birthday-m1@home.example") ?? [];
      expect(lines).toContain("DTSTART;VALUE=DATE:19720229");
      expect(lines).toContain("RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1");
      const recurrence = events[0]?.getFirstPropertyValue("rrule");
      expect(recurrence instanceof ICAL.Recur).toBe(true);
    });

    it("start in 1970 without a year", () => {
      const { feed } = built([], [member("m1", { birthday: { day: 3, month: 1 } })]);
      expect(eventLines(feed.body).get("UID:birthday-m1@home.example")).toContain(
        "DTSTART;VALUE=DATE:19700103",
      );
    });

    it("leave out a member without a birthday", () => {
      expect(built([], [member("m1")]).events).toEqual([]);
    });
  });

  describe("only the events the member takes part in", () => {
    const options = { onlyTakingPart: true };

    it("keeps their events and every profile birthday, and leaves out the others", () => {
      const { events } = built(
        [
          series({ id: "mine", participantIds: [ME] }),
          series({ id: "theirs", participantIds: [OTHER] }),
          series({ id: "made-birthday", category: "birthday", participantIds: [OTHER] }),
          series({ id: "my-made-birthday", category: "birthday", participantIds: [ME, OTHER] }),
        ],
        [member(OTHER, { birthday: { day: 1, month: 5 } })],
        options,
      );
      expect(uids(events)).toEqual([
        `birthday-${OTHER}@home.example`,
        "mine@home.example",
        "my-made-birthday@home.example",
      ]);
    });

    it("keeps everything they see without it", () => {
      const { events } = built([series({ id: "theirs", participantIds: [OTHER] })]);
      expect(uids(events)).toEqual(["theirs@home.example"]);
    });

    it("deletes a changed occurrence they don't take part in from their series", () => {
      const { feed } = built(
        [
          series(
            { repeat: weekly() },
            { changedOccurrences: [changed("2026-11-09T17:00", { participantIds: [OTHER] })] },
          ),
        ],
        [],
        options,
      );
      const byKey = eventLines(feed.body);
      expect([...byKey.keys()]).toEqual(["UID:event-1@home.example"]);
      expect(byKey.get("UID:event-1@home.example")).toContain(
        "EXDATE;TZID=Europe/Warsaw:20261109T170000",
      );
    });

    it("writes a changed occurrence they take part in, of a series they don't, as its own event", () => {
      const { events } = built(
        [
          series(
            { repeat: weekly(), participantIds: [OTHER], private: false },
            { changedOccurrences: [changed("2026-11-09T17:00", { participantIds: [ME] })] },
          ),
        ],
        [],
        options,
      );
      expect(uids(events)).toEqual(["changed-2026-11-09T17:00@home.example"]);
      expect(events[0]?.hasProperty("recurrence-id")).toBe(false);
      expect(events[0]?.hasProperty("rrule")).toBe(false);
      expect(String(events[0]?.getFirstPropertyValue("dtstart"))).toBe("2026-11-09T19:00:00");
    });
  });
});
