import { describe, expect, it } from "vitest";
import {
  formatVersion,
  parseVersion,
  raiseVersion,
  tagOf,
  VersionError,
  versionCodeOf,
  versionOfTag,
} from "./version.ts";

describe("parseVersion", () => {
  it("reads major, minor and patch", () => {
    expect(parseVersion("1.2.3")).toEqual({ major: 1, minor: 2, patch: 3 });
    expect(parseVersion("0.1.0")).toEqual({ major: 0, minor: 1, patch: 0 });
    expect(parseVersion("12.99.99")).toEqual({ major: 12, minor: 99, patch: 99 });
  });

  it.each(["1.2", "1.100.0", "1.2.100", "1.2.3-rc.1", "01.2.3", "1.02.3", "1.2.03", "v1.2.3", ""])(
    "refuses %j",
    (text) => {
      expect(() => parseVersion(text)).toThrow(VersionError);
    },
  );

  it("refuses a major version whose code wouldn't fit an Android versionCode", () => {
    expect(() => parseVersion("210000.0.0")).toThrow(VersionError);
  });
});

describe("versionCodeOf", () => {
  it("is major × 10000 + minor × 100 + patch", () => {
    expect(versionCodeOf(parseVersion("1.2.3"))).toBe(10203);
    expect(versionCodeOf(parseVersion("0.1.0"))).toBe(100);
    expect(versionCodeOf(parseVersion("2.0.0"))).toBe(20000);
    expect(versionCodeOf(parseVersion("1.99.99"))).toBe(19999);
  });

  it("orders codes as the versions are ordered", () => {
    const codes = ["0.9.99", "1.0.0", "1.0.1", "1.1.0", "2.0.0"].map((text) =>
      versionCodeOf(parseVersion(text)),
    );
    expect(codes).toEqual(codes.toSorted((a, b) => a - b));
  });
});

describe("tags", () => {
  it("formats the version and its tag", () => {
    const version = parseVersion("1.2.3");
    expect(formatVersion(version)).toBe("1.2.3");
    expect(tagOf(version)).toBe("mobile-v1.2.3");
  });

  it("reads the version of a mobile tag, and null for any other tag", () => {
    expect(versionOfTag("mobile-v1.2.3")).toEqual({ major: 1, minor: 2, patch: 3 });
    expect(versionOfTag("v1.2.3")).toBeNull();
    expect(versionOfTag("mobile-v1.2")).toBeNull();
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
