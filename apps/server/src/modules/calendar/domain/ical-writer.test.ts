import { describe, expect, it } from "vitest";
import {
  component,
  dateValue,
  escapeText,
  foldLine,
  localDateTimeValue,
  property,
  serialize,
  textProperty,
  unfoldLines,
  utcDateTimeValue,
} from "./ical-writer.ts";

function octets(text: string): number {
  return Buffer.byteLength(text, "utf8");
}

describe("escapeText", () => {
  it("escapes backslashes, semicolons, commas and line breaks", () => {
    expect(escapeText("a\\b;c,d\ne\r\nf\rg")).toBe("a\\\\b\\;c\\,d\\ne\\nf\\ng");
  });

  it("leaves colons and quotes as they are, and drops control characters", () => {
    expect(escapeText('Time: "now"\u0007\tok')).toBe('Time: "now"\tok');
  });
});

describe("property", () => {
  it("writes the parameters in order before the value", () => {
    expect(property("DTSTART", "20260302T170000", { TZID: "Europe/Warsaw" })).toBe(
      "DTSTART;TZID=Europe/Warsaw:20260302T170000",
    );
    expect(property("DTSTART", "20260302", { VALUE: "DATE" })).toBe("DTSTART;VALUE=DATE:20260302");
  });

  it("quotes a parameter value with a colon, semicolon or comma", () => {
    expect(property("X", "v", { P: 'a:b"c' })).toBe('X;P="a:bc":v');
  });

  it("escapes a text value", () => {
    expect(textProperty("SUMMARY", "Tea; cake, and more")).toBe("SUMMARY:Tea\\; cake\\, and more");
  });
});

describe("foldLine", () => {
  it("leaves a line of 75 octets as it is", () => {
    const line = "A".repeat(75);
    expect(foldLine(line)).toBe(line);
  });

  it("folds at 75 octets, each part after the first starting with one space", () => {
    const folded = foldLine("A".repeat(200));
    const parts = folded.split("\r\n");
    expect(parts.map(octets)).toEqual([75, 75, 52]);
    expect(parts.slice(1).every((part) => part.startsWith(" ") && !part.startsWith("  "))).toBe(
      true,
    );
    expect(unfoldLines(folded)).toEqual(["A".repeat(200)]);
  });

  it("never splits a character of several octets", () => {
    const line = `SUMMARY:${"Zażółć gęślą jaźń 🎂 ".repeat(10)}`;
    const parts = foldLine(line).split("\r\n");
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      expect(octets(part)).toBeLessThanOrEqual(75);
      expect(part).not.toContain("�");
      expect(Buffer.from(part, "utf8").toString("utf8")).toBe(part);
    }
    expect(parts.map((part, index) => (index === 0 ? part : part.slice(1))).join("")).toBe(line);
  });

  it("moves a character that doesn't fit whole to the next line", () => {
    const parts = foldLine(`${"A".repeat(74)}🎂`).split("\r\n");
    expect(parts).toEqual(["A".repeat(74), " 🎂"]);
  });
});

describe("serialize", () => {
  it("ends every line with CRLF, the last too", () => {
    const text = serialize(component("VCALENDAR", [property("VERSION", "2.0")]));
    expect(text).toBe("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n");
    expect(text.replaceAll("\r\n", "")).not.toMatch(/[\r\n]/u);
  });
});

describe("unfoldLines", () => {
  it("reads lines of any line ends, unfolded, without empty ones", () => {
    expect(unfoldLines("A:1\nB:2\r\n  folded\r\nC:3\r\n")).toEqual(["A:1", "B:2 folded", "C:3"]);
  });
});

describe("values", () => {
  it("writes days, wall-clock times and moments", () => {
    expect(dateValue("2026-03-02")).toBe("20260302");
    expect(localDateTimeValue("2026-03-02T07:05")).toBe("20260302T070500");
    expect(utcDateTimeValue(new Date("2026-03-02T07:05:09.123Z"))).toBe("20260302T070509Z");
  });
});
