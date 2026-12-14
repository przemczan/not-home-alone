import { describe, expect, it } from "vitest";
import { timeZoneBlock } from "./time-zone-blocks.ts";

describe("timeZoneBlock", () => {
  it("has a block for every zone the event form offers, and UTC", () => {
    const zones = [...Intl.supportedValuesOf("timeZone"), "UTC"];
    expect(zones.filter((zone) => timeZoneBlock(zone) === undefined)).toEqual([]);
  });

  it("gives the zone's rules, named as asked, for a repeat that never ends", () => {
    const block = timeZoneBlock("Europe/Warsaw") ?? [];
    expect(block[0]).toBe("BEGIN:VTIMEZONE");
    expect(block.at(-1)).toBe("END:VTIMEZONE");
    expect(block).toContain("TZID:Europe/Warsaw");
    expect(block).toContain("RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU");
    expect(block.some((line) => /[\r\n]/u.test(line))).toBe(false);
  });

  it("names an alias's block with the alias, as the events' TZID does", () => {
    const block = timeZoneBlock("UTC") ?? [];
    expect(block).toContain("TZID:UTC");
    expect(block.filter((line) => line.startsWith("TZID:"))).toEqual(["TZID:UTC"]);
  });

  it("gives no block for a zone the library lacks", () => {
    expect(timeZoneBlock("Nowhere/Atlantis")).toBeUndefined();
  });
});
