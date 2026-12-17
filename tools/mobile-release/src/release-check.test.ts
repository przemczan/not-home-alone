import { describe, expect, it } from "vitest";
import { checkRelease, ReleaseCheckError } from "./release-check.ts";

const gradleText = `    defaultConfig {
        versionCode = 10203
        versionName = "1.2.3"
    }
`;

const ok = {
  requested: "1.2.3",
  gradleText,
  existingTags: ["mobile-v1.2.2", "v1.2.3"],
  changelogExists: () => true,
};

describe("checkRelease", () => {
  it("gives the version, its code and its tag", () => {
    expect(checkRelease(ok)).toEqual({
      version: "1.2.3",
      versionCode: 10203,
      tag: "mobile-v1.2.3",
    });
  });

  it("refuses a version build.gradle.kts doesn't hold", () => {
    expect(() => checkRelease({ ...ok, requested: "1.2.4" })).toThrow(
      /versionName "1\.2\.3" and versionCode 10203, not "1\.2\.4" and 10204/,
    );
  });

  it("refuses a mismatched versionCode", () => {
    expect(() => checkRelease({ ...ok, gradleText: gradleText.replace("10203", "10204") })).toThrow(
      ReleaseCheckError,
    );
  });

  it("refuses a version already tagged", () => {
    expect(() => checkRelease({ ...ok, existingTags: ["mobile-v1.2.3"] })).toThrow(
      /mobile-v1\.2\.3 is already released/,
    );
  });

  it("refuses a version without both changelogs", () => {
    expect(() =>
      checkRelease({ ...ok, changelogExists: (language) => language === "en-US" }),
    ).toThrow("apps/mobile/fastlane/metadata/android/pl-PL/changelogs/10203.txt is missing");
  });

  it("refuses a version that isn't one", () => {
    expect(() => checkRelease({ ...ok, requested: "1.2.3-rc.1" })).toThrow(ReleaseCheckError);
  });
});
