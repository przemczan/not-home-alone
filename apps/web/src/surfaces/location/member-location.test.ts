import { describe, expect, it } from "vitest";
import { isStale } from "./member-location.tsx";

const now = new Date("2026-12-27T12:00:00Z");
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 60 * 60 * 1000).toISOString();

describe("whether a position is too old to trust", () => {
  it("is after 2 hours, and after 24 for a phone that stays silent at rest", () => {
    expect(isStale({ recordedAt: hoursAgo(3) }, now)).toBe(true);
    expect(isStale({ recordedAt: hoursAgo(3), silentAtRest: true }, now)).toBe(false);
    expect(isStale({ recordedAt: hoursAgo(25), silentAtRest: true }, now)).toBe(true);
  });
});
