import { describe, expect, it } from "vitest";
import { parseVersion } from "../../tools/mobile-release/src/version.ts";
import { mobileReleaseConfig } from "./mobile-release-config.ts";
import { checkVersion, MobileVersionError, nextVersion } from "./mobile-version.ts";

const v = parseVersion;

describe("the mobile semantic-release config", () => {
  it("releases from main, tagged mobile-v<version>, with the app's commits only", () => {
    expect(mobileReleaseConfig.branches).toEqual(["main"]);
    expect(mobileReleaseConfig.tagFormat).toBe("mobile-v${version}");
    expect(mobileReleaseConfig.plugins).toHaveLength(1);
    const [[plugin, options]] = mobileReleaseConfig.plugins;
    expect(plugin).toMatch(/\/scripts\/release\/mobile-app-commits\.ts$/);
    expect(options).toEqual({ preset: "conventionalcommits" });
  });
});

describe("nextVersion", () => {
  it("raises the last release by what the commits call for", () => {
    expect(
      nextVersion({ current: v("1.2.0"), lastReleased: v("1.2.0"), releaseType: "minor" }),
    ).toEqual(v("1.3.0"));
    expect(
      nextVersion({ current: v("1.2.0"), lastReleased: v("1.2.0"), releaseType: "patch" }),
    ).toEqual(v("1.2.1"));
    expect(
      nextVersion({ current: v("1.2.0"), lastReleased: v("1.2.0"), releaseType: "major" }),
    ).toEqual(v("2.0.0"));
  });

  it("starts from build.gradle.kts before the first release", () => {
    expect(nextVersion({ current: v("0.1.0"), lastReleased: null, releaseType: "minor" })).toEqual(
      v("0.2.0"),
    );
  });

  it("starts from build.gradle.kts when a merged bump is above the last release", () => {
    expect(
      nextVersion({ current: v("1.3.0"), lastReleased: v("1.2.0"), releaseType: "patch" }),
    ).toEqual(v("1.3.1"));
  });

  it("starts from the last release when build.gradle.kts is below it", () => {
    expect(
      nextVersion({ current: v("1.0.0"), lastReleased: v("1.2.0"), releaseType: "patch" }),
    ).toEqual(v("1.2.1"));
  });

  it("is null when no app commit calls for a release", () => {
    expect(
      nextVersion({ current: v("1.2.0"), lastReleased: v("1.2.0"), releaseType: null }),
    ).toBeNull();
  });
});

describe("checkVersion", () => {
  it("releases build.gradle.kts's version when the bump covers the commits", () => {
    expect(
      checkVersion({ current: v("1.3.0"), lastReleased: v("1.2.0"), releaseType: "minor" }),
    ).toEqual(v("1.3.0"));
    expect(
      checkVersion({ current: v("1.3.0"), lastReleased: v("1.2.0"), releaseType: "patch" }),
    ).toEqual(v("1.3.0"));
  });

  it("releases build.gradle.kts's version before the first release", () => {
    expect(checkVersion({ current: v("0.2.0"), lastReleased: null, releaseType: "patch" })).toEqual(
      v("0.2.0"),
    );
  });

  it("refuses a version already released", () => {
    expect(() =>
      checkVersion({ current: v("1.2.0"), lastReleased: v("1.2.0"), releaseType: "patch" }),
    ).toThrow(/already released as mobile-v1\.2\.0/);
  });

  it("refuses a bump smaller than the commits since the last release call for", () => {
    expect(() =>
      checkVersion({ current: v("1.2.1"), lastReleased: v("1.2.0"), releaseType: "minor" }),
    ).toThrow(/call for a minor release, at least 1\.3\.0/);
  });

  it("refuses when no app commit calls for a release", () => {
    expect(() =>
      checkVersion({ current: v("1.3.0"), lastReleased: v("1.2.0"), releaseType: null }),
    ).toThrow(MobileVersionError);
  });
});
