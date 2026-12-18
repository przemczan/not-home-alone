// The app's version and the version code derived from it (docs/mobile-app/decisions/0024-app-releases.md):
// versionCode = major × 10000 + minor × 100 + patch, so minor and patch stay below 100.

export class VersionError extends Error {
  override readonly name = "VersionError";
}

/** An app version, such as 1.2.3, its version name and the tag `mobile-v1.2.3`. */
export interface AppVersion {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d?)\.(0|[1-9]\d?)$/;
const MAX_MAJOR = 209_999;

/** The tag prefix of app releases; the server's releases are `v<version>`. */
export const TAG_PREFIX = "mobile-v";

/** Parses `1.2.3`; minor and patch are 0–99 and there is no prerelease part. */
export function parseVersion(text: string): AppVersion {
  const match = VERSION.exec(text);
  if (match === null) {
    throw new VersionError(
      `"${text}" is not an app version such as 1.2.3 (minor and patch 0–99, no prerelease)`,
    );
  }
  const [major = 0, minor = 0, patch = 0] = match.slice(1).map(Number);
  if (major > MAX_MAJOR) throw new VersionError(`${text}: the major version is above ${MAX_MAJOR}`);
  return { major, minor, patch };
}

export function formatVersion(version: AppVersion): string {
  return `${version.major}.${version.minor}.${version.patch}`;
}

export function versionCodeOf(version: AppVersion): number {
  return version.major * 10_000 + version.minor * 100 + version.patch;
}

export function tagOf(version: AppVersion): string {
  return `${TAG_PREFIX}${formatVersion(version)}`;
}

/** How far a release moves the version, as Conventional Commits call for it. */
export type ReleaseType = "major" | "minor" | "patch";

/** The version a release of the type makes from this one; minor and patch still stay below 100. */
export function raiseVersion(version: AppVersion, type: ReleaseType): AppVersion {
  const next =
    type === "major"
      ? { major: version.major + 1, minor: 0, patch: 0 }
      : type === "minor"
        ? { major: version.major, minor: version.minor + 1, patch: 0 }
        : { major: version.major, minor: version.minor, patch: version.patch + 1 };
  return parseVersion(formatVersion(next));
}

/** The version a `mobile-v1.2.3` tag names, or null for any other tag. */
export function versionOfTag(tag: string): AppVersion | null {
  if (!tag.startsWith(TAG_PREFIX)) return null;
  try {
    return parseVersion(tag.slice(TAG_PREFIX.length));
  } catch {
    return null;
  }
}
