import { expect, it } from "vitest";
import { createWorkerOutsideFileReader } from "./worker-outside-file-reader.ts";

const READING = {
  familyTimeZone: "Europe/Warsaw",
  from: new Date("2026-01-01T00:00:00Z"),
  to: new Date("2027-01-01T00:00:00Z"),
};

function fileOf(...eventLines: string[]): Uint8Array {
  const lines = ["BEGIN:VCALENDAR", "BEGIN:VEVENT", ...eventLines, "END:VEVENT", "END:VCALENDAR"];
  return new TextEncoder().encode(lines.join("\r\n"));
}

function numbersTo(last: number): string {
  return [...Array(last + 1).keys()].join(",");
}

it("reads a file in its worker, the occurrences of an event sharing its texts", async () => {
  const file = fileOf(
    "DTSTART;VALUE=DATE:20261224",
    "DTEND;VALUE=DATE:20261226",
    "RDATE;VALUE=DATE:20260106",
    "SUMMARY:Holiday",
  );
  const texts = { title: "Holiday", place: "", description: "" };
  const read = await createWorkerOutsideFileReader().read(file, READING);
  expect(read).toEqual({
    kind: "read",
    skipped: 0,
    occurrences: [
      { allDay: true, startDate: "2026-01-06", endDate: "2026-01-07", texts },
      { allDay: true, startDate: "2026-12-24", endDate: "2026-12-25", texts },
    ],
  });
  expect(read.kind === "read" && read.occurrences[0]?.texts).toBe(
    read.kind === "read" && read.occurrences[1]?.texts,
  );
  // The caller keeps its bytes.
  expect(file.byteLength).toBeGreaterThan(0);
});

it("stops a rule made to take long at the time limit, while the server's thread goes on", async () => {
  // Counts the days' 86,400 seconds one by one, for some ten seconds.
  const eachSecond = `BYHOUR=${numbersTo(23)};BYMINUTE=${numbersTo(59)};BYSECOND=${numbersTo(59)}`;
  const file = fileOf(
    "DTSTART:19500101T100000Z",
    `RRULE:FREQ=DAILY;${eachSecond};BYSETPOS=366;COUNT=99999`,
  );
  let ticks = 0;
  const timer = setInterval(() => (ticks += 1), 10);
  const read = await createWorkerOutsideFileReader({ timeLimitMs: 200 }).read(file, READING);
  clearInterval(timer);
  expect(read).toEqual({ kind: "failed", reason: "reading-timed-out" });
  expect(ticks).toBeGreaterThan(5);
});
