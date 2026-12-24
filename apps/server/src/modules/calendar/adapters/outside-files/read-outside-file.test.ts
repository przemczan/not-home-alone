import { describe, expect, it } from "vitest";
import { readOutsideFile, type OutsideFileJob } from "./read-outside-file.ts";

const LIMITS = { events: 50, occurrences: 50, texts: { title: 10, place: 20, description: 30 } };

function read(file: string, job: { from?: string; to?: string } & Partial<OutsideFileJob> = {}) {
  const { from = "2026-01-01", to = "2027-01-01", ...rest } = job;
  return readOutsideFile(new TextEncoder().encode(file), {
    familyTimeZone: "Europe/Warsaw",
    span: { from: Date.parse(from), to: Date.parse(to) },
    limits: LIMITS,
    ...rest,
  });
}

function calendar(...blocks: string[]): string {
  return ["BEGIN:VCALENDAR", "VERSION:2.0", ...blocks, "END:VCALENDAR", ""].join("\r\n");
}

function event(...lines: string[]): string {
  return ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");
}

/** The occurrences by start, each as "start/end title", and how many events were skipped. */
function shown(file: string, job?: Parameters<typeof read>[1]) {
  const result = read(file, job);
  if (result.kind === "failed") throw new Error(result.reason);
  const occurrences = result.occurrences
    .toSorted((one, other) => one.startsAt - other.startsAt)
    .map(({ startsAt, endsAt, texts, allDay }) => {
      const [start, end] = [startsAt, endsAt].map((moment) =>
        new Date(moment).toISOString().slice(0, allDay ? 10 : 16),
      );
      return `${start}/${end} ${result.texts[texts]?.title}`.trim();
    });
  return { occurrences, skipped: result.skipped };
}

describe("repeats", () => {
  it("follows a weekly series across a clock change, with its deleted, moved and cancelled occurrences", () => {
    const file = calendar(
      event(
        "UID:swim",
        "SUMMARY:Swim",
        "DTSTART;TZID=Europe/Warsaw:20260310T170000",
        "DTEND;TZID=Europe/Warsaw:20260310T180000",
        "RRULE:FREQ=WEEKLY;UNTIL=20260428T150000Z;BYDAY=TU",
        "EXDATE;TZID=Europe/Warsaw:20260317T170000",
        "EXDATE;VALUE=DATE:20260414",
      ),
      event(
        "UID:swim",
        "SUMMARY:Moved",
        "RECURRENCE-ID;TZID=Europe/Warsaw:20260407T170000",
        "DTSTART:20260408T100000Z",
        "DTEND:20260408T110000Z",
      ),
      event(
        "UID:swim",
        "STATUS:CANCELLED",
        "RECURRENCE-ID:20260421T150000Z",
        "DTSTART:20260421T150000Z",
      ),
    );
    expect(shown(file)).toEqual({
      occurrences: [
        "2026-03-10T16:00/2026-03-10T17:00 Swim",
        "2026-03-24T16:00/2026-03-24T17:00 Swim",
        "2026-03-31T15:00/2026-03-31T16:00 Swim",
        "2026-04-08T10:00/2026-04-08T11:00 Moved",
        "2026-04-28T15:00/2026-04-28T16:00 Swim",
      ],
      skipped: 0,
    });
  });

  it("shows an occurrence moved into the range and none moved out of it", () => {
    const file = calendar(
      event("UID:a", "DTSTART:20260101T100000Z", "RRULE:FREQ=MONTHLY", "SUMMARY:Series"),
      event("UID:a", "RECURRENCE-ID:20260101T100000Z", "DTSTART:20260310T100000Z", "SUMMARY:In"),
      event("UID:a", "RECURRENCE-ID:20260301T100000Z", "DTSTART:20260501T110000Z", "SUMMARY:Out"),
      event("UID:gone", "RECURRENCE-ID:20260302T100000Z", "DTSTART:20260303T100000Z"),
    );
    expect(shown(file, { from: "2026-03-01", to: "2026-04-01" }).occurrences).toEqual([
      "2026-03-03T10:00/2026-03-03T10:00",
      "2026-03-10T10:00/2026-03-10T10:00 In",
    ]);
  });

  it("follows monthly weekdays, added times and a start off the rule, which COUNT counts", () => {
    const file = calendar(
      event("DTSTART:20260113T080000Z", "RRULE:FREQ=MONTHLY;BYDAY=2TU;COUNT=3", "SUMMARY:Second"),
      event(
        "DTSTART:20260601T080000Z",
        "DURATION:PT30M",
        "RDATE;VALUE=PERIOD:20260603T080000Z/PT2H",
        "SUMMARY:Added",
      ),
      event("DTSTART:20260701T080000Z", "RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=2", "SUMMARY:Off"),
    );
    expect(shown(file).occurrences).toEqual([
      "2026-01-13T08:00/2026-01-13T08:00 Second",
      "2026-02-10T08:00/2026-02-10T08:00 Second",
      "2026-03-10T08:00/2026-03-10T08:00 Second",
      "2026-06-01T08:00/2026-06-01T08:30 Added",
      "2026-06-03T08:00/2026-06-03T10:00 Added",
      "2026-07-01T08:00/2026-07-01T08:00 Off",
      "2026-07-06T08:00/2026-07-06T08:00 Off",
    ]);
  });

  it("takes the version with the highest SEQUENCE, and leaves out a cancelled event", () => {
    const file = calendar(
      event("UID:a", "SEQUENCE:2", "DTSTART:20260105T100000Z", "SUMMARY:New"),
      event("UID:a", "SEQUENCE:1", "DTSTART:20260104T100000Z", "SUMMARY:Old"),
      event("UID:b", "DTSTART:20260106T100000Z", "STATUS:CANCELLED"),
    );
    expect(shown(file)).toEqual({
      occurrences: ["2026-01-05T10:00/2026-01-05T10:00 New"],
      skipped: 0,
    });
  });
});

describe("all-day events", () => {
  it("reads single, several and yearly days, with an end day that isn't part of them", () => {
    const file = calendar(
      event("DTSTART;VALUE=DATE:20260501", "SUMMARY:Single"),
      event("DTSTART;VALUE=DATE:20260710", "DTEND;VALUE=DATE:20260713", "SUMMARY:Trip"),
      event("DTSTART;VALUE=DATE:19800229", "RRULE:FREQ=YEARLY", "SUMMARY:Leap"),
      event("DTSTART;VALUE=DATE:19801224", "RRULE:FREQ=YEARLY", "SUMMARY:Eve"),
    );
    // The ends here are the moments the last days end at.
    expect(shown(file).occurrences).toEqual([
      "2026-05-01/2026-05-02 Single",
      "2026-07-10/2026-07-13 Trip",
      "2026-12-24/2026-12-25 Eve",
    ]);
  });
});

describe("time zones", () => {
  it("knows Outlook's Windows names and vendors' prefixes", () => {
    const file = calendar(
      event("DTSTART;TZID=Central European Standard Time:20260701T120000", "SUMMARY:Windows"),
      event("DTSTART;TZID=/mozilla.org/20050126_1/America/New_York:20260702T120000"),
    );
    expect(shown(file).occurrences).toEqual([
      "2026-07-01T10:00/2026-07-01T10:00 Windows",
      "2026-07-02T16:00/2026-07-02T16:00",
    ]);
  });

  it("works out a zone the file defines itself, in winter, in summer and in the skipped hour", () => {
    const zone = [
      "BEGIN:VTIMEZONE",
      "TZID:(UTC+01:00) Sarajevo, Skopje, Warsaw, Zagreb",
      "BEGIN:STANDARD",
      "DTSTART:16010101T030000",
      "TZOFFSETFROM:+0200",
      "TZOFFSETTO:+0100",
      "RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=10",
      "END:STANDARD",
      "BEGIN:DAYLIGHT",
      "DTSTART:16010101T020000",
      "TZOFFSETFROM:+0100",
      "TZOFFSETTO:+0200",
      "RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=3",
      "END:DAYLIGHT",
      "END:VTIMEZONE",
    ].join("\r\n");
    const tzid = 'TZID="(UTC+01:00) Sarajevo, Skopje, Warsaw, Zagreb"';
    const file = calendar(
      event(`DTSTART;${tzid}:20260115T120000`, "RRULE:FREQ=MONTHLY;INTERVAL=6;COUNT=2"),
      event(`DTSTART;${tzid}:20260329T023000`),
      event(`DTSTART;${tzid}:20261025T023000`),
      zone,
    );
    expect(shown(file).occurrences).toEqual([
      "2026-01-15T11:00/2026-01-15T11:00",
      "2026-03-29T01:30/2026-03-29T01:30",
      "2026-07-15T10:00/2026-07-15T10:00",
      "2026-10-25T00:30/2026-10-25T00:30",
    ]);
  });

  it("places a floating time in the family's zone", () => {
    const file = calendar("X-WR-TIMEZONE:Asia/Tokyo", event("DTSTART:20260701T120000"));
    expect(shown(file, { familyTimeZone: "America/New_York" }).occurrences).toEqual([
      "2026-07-01T16:00/2026-07-01T16:00",
    ]);
  });
});

describe("what it can't read", () => {
  it("skips and counts only the events it can't follow", () => {
    const start = "DTSTART:20260105T100000Z";
    const file = calendar(
      event("DTSTART;TZID=Middle-earth:20260105T100000"),
      event(start, "RRULE:FREQ=SECONDLY"),
      event(start, "RRULE:FREQ=DAILY;X-SKIP=1"),
      event(start, "RRULE:FREQ=DAILY", "EXRULE:FREQ=WEEKLY"),
      event(start, "DTEND:20260105T090000Z"),
      event("DTSTART 20260105"),
      event(start, "RECURRENCE-ID;RANGE=THISANDFUTURE:20260104T100000Z"),
      ["BEGIN:VEVENT", start].join("\r\n"),
      event(start, "ATTENDEE;broken", "no property at all", "SUMMARY:Fine"),
    );
    expect(shown(file)).toEqual({
      occurrences: ["2026-01-05T10:00/2026-01-05T10:00 Fine"],
      skipped: 8,
    });
  });

  it.each([
    ["a page", "<!DOCTYPE html>\n<html><body>Sign in</body></html>"],
    ["nothing", ""],
    ["a file cut off on its way", "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:2026"],
  ])("refuses %s", (_, file) => {
    expect(read(file)).toEqual({ kind: "failed", reason: "not-a-calendar" });
  });

  it("refuses too many events or occurrences rather than cutting them off", () => {
    const daily = event("DTSTART:20260101T100000Z", "RRULE:FREQ=DAILY;COUNT=3");
    const file = calendar(daily, daily);
    const withLimits = (events: number, occurrences: number) =>
      read(file, { limits: { ...LIMITS, events, occurrences } });
    expect(withLimits(2, 6)).toMatchObject({ kind: "read" });
    expect(withLimits(1, 6)).toEqual({ kind: "failed", reason: "too-many-events" });
    expect(withLimits(2, 5)).toEqual({ kind: "failed", reason: "too-many-occurrences" });
  });
});

it("gives only what overlaps the range, its end left out", () => {
  const file = calendar(
    event("DTSTART:20260301T100000Z", "DTEND:20260302T000000Z", "SUMMARY:Before"),
    event("DTSTART:20260301T100000Z", "DTEND:20260302T000100Z", "SUMMARY:Into"),
    event("DTSTART:20260302T000000Z", "SUMMARY:Moment"),
    event("DTSTART;VALUE=DATE:20260302", "SUMMARY:Day"),
    event("DTSTART:20260303T000000Z", "SUMMARY:After"),
  );
  const { occurrences } = shown(file, { from: "2026-03-02", to: "2026-03-03" });
  expect(occurrences.map((one) => one.split(" ")[1])).toEqual(["Into", "Moment", "Day"]);
});

it("cuts an event that never really ends to the years a calendar can show", () => {
  const file = calendar(
    event("DTSTART:20260301T100000Z", "DTEND:99991231T235959Z", "SUMMARY:Forever"),
    event("DTSTART;VALUE=DATE:20260302", "DURATION:P3000000D", "SUMMARY:Longer"),
    event("DTSTART:00000101T000000Z", "DTEND:20260303T000000Z", "SUMMARY:Always"),
  );
  expect(shown(file)).toEqual({
    occurrences: [
      "0001-01-02T00:00/2026-03-03T00:00 Always",
      "2026-03-01T10:00/9999-12-31T00:00 Forever",
      "2026-03-02/9999-12-31 Longer",
    ],
    skipped: 0,
  });
});

it("reads folded and escaped texts of every calendar in the file, cut to their limits", () => {
  const folded = Buffer.from("DESCRIPTION:Żółw\\, one\\ntwo ");
  const cutInsideCharacter = 13;
  const bytes = Buffer.concat([
    Buffer.from(`\uFEFF${calendar(event("DTSTART:20260101T100000Z", "SUMMARY:123456789😀"))}`),
    Buffer.from("BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20260101T100000Z\nLOCATION: Home \n"),
    folded.subarray(0, cutInsideCharacter),
    Buffer.from("\n "),
    folded.subarray(cutInsideCharacter),
    Buffer.from("\nEND:VEVENT\nEND:VCALENDAR"),
  ]);
  expect(
    readOutsideFile(bytes, {
      familyTimeZone: "Europe/Warsaw",
      span: { from: Date.parse("2026-01-01"), to: Date.parse("2026-01-02") },
      limits: LIMITS,
    }),
  ).toMatchObject({
    texts: [
      { title: "123456789", place: "", description: "" },
      { title: "", place: "Home", description: "Żółw, one\ntwo" },
    ],
  });
});
