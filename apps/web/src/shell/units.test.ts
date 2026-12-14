import { GIB, MIB } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import {
  formatBytesToRead,
  formatDuration,
  formatSize,
  parseSize,
  sizeInputValue,
} from "./units.ts";

describe("parseSize", () => {
  it.each([
    ["250", "MB", 262_144_000],
    [" 100 ", "MB", 100 * MIB],
    ["2", "GB", 2 * GIB],
    ["0.5", "GB", 512 * MIB],
    ["0,5", "GB", 512 * MIB],
    ["37.2", "GB", Math.round(37.2 * GIB)],
  ] as const)("reads %j %s as %d bytes", (text, unit, bytes) => {
    expect(parseSize(text, unit)).toBe(bytes);
  });

  it.each([
    ["", "MB"],
    ["abc", "MB"],
    ["2.5", "MB"],
    ["-1", "MB"],
    ["1e3", "MB"],
    ["0.25", "GB"],
    ["1.", "GB"],
    [".5", "GB"],
    ["1 000", "GB"],
  ] as const)("refuses %j in %s", (text, unit) => {
    expect(parseSize(text, unit)).toBeUndefined();
  });
});

describe("sizeInputValue", () => {
  it("shows whole MB and GB with one decimal, in the language's decimal mark", () => {
    expect(sizeInputValue(100 * MIB, "MB", "en")).toBe("100");
    expect(sizeInputValue(10 * GIB, "MB", "en")).toBe("10240");
    expect(sizeInputValue(2 * GIB, "GB", "en")).toBe("2");
    expect(sizeInputValue(512 * MIB, "GB", "en")).toBe("0.5");
    expect(sizeInputValue(512 * MIB, "GB", "pl")).toBe("0,5");
  });
});

describe("formatSize", () => {
  it("shows GB from 1 GB up and MB below", () => {
    expect(formatSize(Math.round(37.2 * GIB), "en")).toBe("37.2 GB");
    expect(formatSize(Math.round(37.2 * GIB), "pl")).toBe("37,2 GB");
    expect(formatSize(512 * MIB, "en")).toBe("512 MB");
    expect(formatSize(MIB, "en")).toBe("1 MB");
  });

  it("shows the unit given", () => {
    expect(formatSize(512 * MIB, "en", "GB")).toBe("0.5 GB");
    expect(formatSize(1024 * GIB, "en", "GB")).toBe("1,024 GB");
  });
});

describe("formatBytesToRead", () => {
  it("shows B under 1 KB, KB under 1 MB, and MB or GB from there", () => {
    expect(formatBytesToRead(0, "en")).toBe("0 B");
    expect(formatBytesToRead(900, "en")).toBe("900 B");
    expect(formatBytesToRead(1536, "pl")).toBe("1,5 KB");
    expect(formatBytesToRead(3 * MIB, "en")).toBe("3 MB");
    expect(formatBytesToRead(2 * GIB, "en")).toBe("2 GB");
  });
});

describe("formatDuration", () => {
  it("writes whole days, hours and minutes, leaving out the parts that are zero", () => {
    expect(formatDuration(43_200, "en")).toBe("30 days");
    expect(formatDuration(60, "en")).toBe("1 hour");
    expect(formatDuration(90, "en")).toBe("1 hour, 30 minutes");
    expect(formatDuration(1505, "en")).toBe("1 day, 1 hour, 5 minutes");
    expect(formatDuration(0, "en")).toBe("0 minutes");
  });

  it("writes them in the language's own words", () => {
    expect(formatDuration(720, "pl")).toBe("12 godzin");
    expect(formatDuration(43_200, "pl")).toBe("30 dni");
  });
});
