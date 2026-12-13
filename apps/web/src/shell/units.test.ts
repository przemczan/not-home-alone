import { GIB, MIB } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { formatSize, parseSize, sizeInputValue } from "./units.ts";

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
