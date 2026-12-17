// The app's version literals in the Android app's Gradle file. They stay literals, not computed, as
// F-Droid reads them from the file (docs/mobile-app/decisions/0024-app-releases.md).
import { type AppVersion, formatVersion, versionCodeOf } from "./version.ts";

/** The Android app's Gradle file, from the repository's root. */
export const GRADLE_FILE = "apps/mobile/androidApp/build.gradle.kts";

export class GradleVersionError extends Error {
  override readonly name = "GradleVersionError";
}

/** The version as build.gradle.kts gives it. */
export interface GradleVersion {
  readonly versionName: string;
  readonly versionCode: number;
}

// Indented as defaultConfig's properties are, so a versionCode elsewhere isn't taken for it.
const VERSION_CODE = /^( {8}versionCode = )(\d+)$/gm;
const VERSION_NAME = /^( {8}versionName = ")([^"\n]*)(")$/gm;

function onlyMatch(text: string, pattern: RegExp, name: string): RegExpMatchArray {
  const matches = [...text.matchAll(pattern)];
  const [only] = matches;
  if (only === undefined || matches.length !== 1) {
    throw new GradleVersionError(
      `${GRADLE_FILE} should set ${name} once in defaultConfig, as a literal; found ${matches.length}`,
    );
  }
  return only;
}

export function readAppVersion(text: string): GradleVersion {
  const code = onlyMatch(text, VERSION_CODE, "versionCode");
  const name = onlyMatch(text, VERSION_NAME, "versionName");
  return { versionName: name[2] ?? "", versionCode: Number(code[2]) };
}

/** The file with both literals set to the version, and nothing else changed. */
export function writeAppVersion(text: string, version: AppVersion): string {
  onlyMatch(text, VERSION_CODE, "versionCode");
  onlyMatch(text, VERSION_NAME, "versionName");
  return text
    .replace(VERSION_CODE, (_, start: string) => `${start}${versionCodeOf(version)}`)
    .replace(
      VERSION_NAME,
      (_, start: string, _name: string, end: string) => `${start}${formatVersion(version)}${end}`,
    );
}
