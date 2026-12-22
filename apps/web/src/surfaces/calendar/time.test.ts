import { describe, expect, it } from "vitest";
import { instantAt } from "./time.ts";

const at = (date: string, time: string, timeZone: string) =>
  instantAt({ date, time }, timeZone).toISOString();

describe("the moment a wall clock shows", () => {
  it("lands a skipped time just after the gap, east and west of UTC", () => {
    // 02:30 doesn't happen; it reads as 03:30 on the new offset.
    expect(at("2026-03-08", "02:30", "America/New_York")).toBe("2026-03-08T07:30:00.000Z");
    expect(at("2026-03-29", "02:30", "Europe/Warsaw")).toBe("2026-03-29T01:30:00.000Z");
  });

  it("takes the first of a time shown twice", () => {
    expect(at("2026-11-01", "01:30", "America/New_York")).toBe("2026-11-01T05:30:00.000Z");
    expect(at("2026-10-25", "02:30", "Europe/Warsaw")).toBe("2026-10-25T00:30:00.000Z");
  });
});
