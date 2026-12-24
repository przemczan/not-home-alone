import { describe, expect, it } from "vitest";
import {
  formatVersion,
  parseVersion,
  raiseVersion,
  tagOf,
  VersionError,
  versionCodeOf,
  versionOfBetaTag,
  versionOfTag,
} from "./version.ts";

describe("parseVersion", () => {
  it("reads major, minor and patch", () => {
    expect(parseVersion("1.2.3")).toEqual({ major: 1, minor: 2, patch: 3 });
    expect(parseVersion("0.1.0")).toEqual({ major: 0, minor: 1, patch: 0 });
    expect(parseVersion("12.99.99")).toEqual({ major: 12, minor: 99, patch: 99 });
    expect(parseVersion("1.2.3-beta.98")).toEqual({ major: 1, minor: 2, patch: 3, beta: 98 });
  });

  it.each([
    "1.2",
    "1.100.0",
    "1.2.100",
    "1.2.3-rc.1",
    "1.2.3-beta.0",
    "01.2.3",
    "1.02.3",
    "1.2.03",
    "v1.2.3",
    "",
  ])("refuses %j", (text) => {
    expect(() => parseVersion(text)).toThrow(VersionError);
  });

  it("refuses a major version whose code wouldn't fit an Android versionCode", () => {
    expect(versionCodeOf(parseVersion("2099.99.99"))).toBeLessThan(2_100_000_000);
    expect(() => parseVersion("2100.0.0")).toThrow(VersionError);
  });

  it("refuses beta 99, whose code is the stable release's", () => {
    expect(() => parseVersion("1.2.3-beta.99")).toThrow(/at most 98 betas/);
  });
});

describe("versionCodeOf", () => {
  it("puts each beta above every earlier build and below its stable release", () => {
    // 0.10.0 went out as 1000, before betas had a place in the code.
    const codes = ["0.10.1-beta.1", "0.10.1-beta.2", "0.10.1", "0.11.0-beta.1", "0.11.0"].map(
      (text) => versionCodeOf(parseVersion(text)),
    );
    expect([1000, ...codes]).toEqual([1000, 100101, 100102, 100199, 110001, 110099]);
  });
});

describe("tags", () => {
  it("formats the version and its tag", () => {
    const version = parseVersion("1.2.3");
    expect(formatVersion(version)).toBe("1.2.3");
    expect(tagOf(version)).toBe("mobile-v1.2.3");
    expect(tagOf(parseVersion("1.2.3-beta.4"))).toBe("mobile-beta-v1.2.3-beta.4");
  });

  it("reads the version of a mobile tag, and null for any other tag", () => {
    expect(versionOfTag("mobile-v1.2.3")).toEqual({ major: 1, minor: 2, patch: 3 });
    expect(versionOfTag("v1.2.3")).toBeNull();
    expect(versionOfTag("mobile-v1.2")).toBeNull();
    expect(versionOfTag("mobile-v1.2.3-beta.4")).toBeNull();
  });

  it("reads the version of a beta's tag, and null for any other tag", () => {
    expect(versionOfBetaTag("mobile-beta-v1.2.3-beta.4")).toEqual(parseVersion("1.2.3-beta.4"));
    expect(versionOfBetaTag("mobile-beta-v1.2.3")).toBeNull();
    expect(versionOfBetaTag("v1.2.3-beta.4")).toBeNull();
  });
});

describe("raiseVersion", () => {
  const version = { major: 1, minor: 2, patch: 3 };

  it("moves the part the release type names and zeroes the ones after it", () => {
    expect(raiseVersion(version, "major")).toEqual({ major: 2, minor: 0, patch: 0 });
    expect(raiseVersion(version, "minor")).toEqual({ major: 1, minor: 3, patch: 0 });
    expect(raiseVersion(version, "patch")).toEqual({ major: 1, minor: 2, patch: 4 });
  });

  it("refuses a minor or patch of 100, which the version code can't hold", () => {
    expect(() => raiseVersion({ major: 1, minor: 99, patch: 0 }, "minor")).toThrow(VersionError);
    expect(() => raiseVersion({ major: 1, minor: 0, patch: 99 }, "patch")).toThrow(VersionError);
  });
});
