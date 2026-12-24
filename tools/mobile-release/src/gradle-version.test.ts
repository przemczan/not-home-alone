import { describe, expect, it } from "vitest";
import { GradleVersionError, readAppVersion, writeAppVersion } from "./gradle-version.ts";
import { parseVersion } from "./version.ts";

const GRADLE_SNIPPET = `android {
    namespace = "com.nothomealone"

    defaultConfig {
        applicationId = "com.notnullsoft.nothomealone"
        // Literals, as F-Droid reads them.
        versionCode = 1
        versionName = "0.1.0"

        manifestPlaceholders["appSignInScheme"] = appSignInScheme
    }
}
`;

describe("readAppVersion", () => {
  it("reads both literals", () => {
    expect(readAppVersion(GRADLE_SNIPPET)).toEqual({ versionName: "0.1.0", versionCode: 1 });
  });

  it("refuses a file without them", () => {
    expect(() =>
      readAppVersion(GRADLE_SNIPPET.replace("versionCode = 1", "versionCode = code")),
    ).toThrow(GradleVersionError);
    expect(() => readAppVersion(GRADLE_SNIPPET.replace(/ +versionName.*\n/, ""))).toThrow(
      /versionName.*found 0/,
    );
  });

  it("refuses a file that sets one twice", () => {
    const twice = GRADLE_SNIPPET.replace(
      "        versionCode = 1\n",
      "        versionCode = 1\n        versionCode = 2\n",
    );
    expect(() => readAppVersion(twice)).toThrow(/versionCode.*found 2/);
  });
});

describe("writeAppVersion", () => {
  it("sets both literals and changes nothing else", () => {
    const written = writeAppVersion(GRADLE_SNIPPET, parseVersion("1.2.3"));
    expect(readAppVersion(written)).toEqual({ versionName: "1.2.3", versionCode: 1020399 });
    expect(written).toBe(
      GRADLE_SNIPPET.replace("versionCode = 1", "versionCode = 1020399").replace(
        '"0.1.0"',
        '"1.2.3"',
      ),
    );
  });

  it("refuses a file without the literals", () => {
    expect(() => writeAppVersion("android {}\n", parseVersion("1.0.0"))).toThrow(
      GradleVersionError,
    );
  });
});
