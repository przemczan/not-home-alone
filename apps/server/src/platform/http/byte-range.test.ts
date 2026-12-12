import { describe, expect, it } from "vitest";
import { etagMatches, parseRange } from "./byte-range.ts";

describe("parseRange", () => {
  it("serves no range without a header", () => {
    expect(parseRange(undefined, 100)).toEqual({ kind: "none" });
  });

  it.each([
    ["bytes=0-9", { start: 0, end: 9 }],
    ["bytes=10-", { start: 10, end: 99 }],
    ["bytes=-5", { start: 95, end: 99 }],
    ["bytes=90-200", { start: 90, end: 99 }],
    ["bytes=-500", { start: 0, end: 99 }],
    ["bytes=99-99", { start: 99, end: 99 }],
    ["BYTES=0-0", { start: 0, end: 0 }],
    ["bytes= 5-6 ", { start: 5, end: 6 }],
  ])("reads %s", (header, range) => {
    expect(parseRange(header, 100)).toEqual({ kind: "range", range });
  });

  it.each([
    "bytes=0-1,5-6",
    "bytes=0-1, 5-6",
    "bytes=-",
    "bytes=5-4",
    "bytes=a-b",
    "bytes=1.5-2",
    "bytes=+1-2",
    "bytes 0-9",
    "items=0-9",
    "bytes=0-9;x",
    "",
  ])("ignores %j and sends the whole file", (header) => {
    expect(parseRange(header, 100)).toEqual({ kind: "none" });
  });

  it.each(["bytes=100-", "bytes=100-200", "bytes=-0", "bytes=999999999999999999999-"])(
    "refuses %s of 100 bytes",
    (header) => {
      expect(parseRange(header, 100)).toEqual({ kind: "unsatisfiable" });
    },
  );

  it("refuses any range of an empty file", () => {
    expect(parseRange("bytes=0-", 0)).toEqual({ kind: "unsatisfiable" });
    expect(parseRange("bytes=-1", 0)).toEqual({ kind: "unsatisfiable" });
  });
});

describe("etagMatches", () => {
  const etag = '"abc"';

  it("matches the tag alone or in a list", () => {
    expect(etagMatches('"abc"', etag, "strong")).toBe(true);
    expect(etagMatches('"x", "abc"', etag, "strong")).toBe(true);
    expect(etagMatches('"x","abc"', etag, "weak")).toBe(true);
  });

  it("matches anything with *", () => {
    expect(etagMatches("*", etag, "weak")).toBe(true);
    expect(etagMatches(" * ", etag, "strong")).toBe(true);
  });

  it("matches a weak tag only in a weak comparison", () => {
    expect(etagMatches('W/"abc"', etag, "weak")).toBe(true);
    expect(etagMatches('W/"abc"', etag, "strong")).toBe(false);
  });

  it("doesn't match another tag, an unquoted one or a date", () => {
    expect(etagMatches('"abcd"', etag, "weak")).toBe(false);
    expect(etagMatches("abc", etag, "weak")).toBe(false);
    expect(etagMatches("Tue, 15 Nov 1994 08:12:31 GMT", etag, "strong")).toBe(false);
  });
});
