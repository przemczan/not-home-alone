import { describe, expect, it } from "vitest";
import { compareVersions } from "./semver.ts";

describe("compareVersions", () => {
  it.each([
    ["1.2.3", "1.2.3", 0],
    ["1.2.4", "1.2.3", 1],
    ["1.3.0", "1.2.9", 1],
    ["2.0.0", "1.99.99", 1],
    ["1.10.0", "1.9.0", 1],
    ["0.9.0", "1.0.0", -1],
  ])("orders %s against %s", (left, right, sign) => {
    expect(Math.sign(compareVersions(left, right))).toBe(sign);
  });

  it.each(["1.2", "1.2.3.4", "01.2.3", "1.2.3-beta", "v1.2.3", ""])("refuses %j", (version) => {
    expect(() => compareVersions(version, "1.0.0")).toThrow(RangeError);
  });
});
