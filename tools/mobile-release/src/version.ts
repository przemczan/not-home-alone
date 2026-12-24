// The app's version and the version code derived from it (docs/mobile-app/decisions/0024-app-releases.md):
// versionCode = (major × 10000 + minor × 100 + patch) × 100, plus N for beta N or 99 for the stable
// release, so minor and patch stay below 100 and N below 99.

export class VersionError extends Error {
  override readonly name = "VersionError";
}

/** An app version, such as 1.2.3, or a beta of one, 1.2.3-beta.1. */
export interface AppVersion {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  /** A beta's number, from 1; absent for a stable release. */
  readonly beta?: number;
}

const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d?)\.(0|[1-9]\d?)(?:-beta\.([1-9]\d*))?$/;
/** Google Play takes version codes up to 2,100,000,000. */
const MAX_MAJOR = 2099;
/** The last two digits of a stable release's code, above those of all its betas. */
const STABLE_SLOT = 99;

/** The tag prefix of app releases; the server's releases are `v<version>`. */
export const TAG_PREFIX = "mobile-v";
/** The tag prefix of app betas: F-Droid takes every tag that starts with `mobile-v` for a release. */
export const BETA_TAG_PREFIX = "mobile-beta-v";

/** Parses `1.2.3` or `1.2.3-beta.1`; minor and patch are 0–99, a beta's number 1–98. */
export function parseVersion(text: string): AppVersion {
  const match = VERSION.exec(text);
  if (match === null) {
    throw new VersionError(
      `"${text}" is not an app version such as 1.2.3 or 1.2.3-beta.1 (minor and patch 0–99)`,
    );
  }
  const [major = 0, minor = 0, patch = 0] = match.slice(1).map(Number);
  if (major > MAX_MAJOR) throw new VersionError(`${text}: the major version is above ${MAX_MAJOR}`);
  if (match[4] === undefined) return { major, minor, patch };
  const beta = Number(match[4]);
  if (beta >= STABLE_SLOT) {
    throw new VersionError(
      `${text}: a version has at most ${STABLE_SLOT - 1} betas, as the version code ending in ` +
        `${STABLE_SLOT} is its stable release's`,
    );
  }
  return { major, minor, patch, beta };
}

export function formatVersion(version: AppVersion): string {
  const stable = `${version.major}.${version.minor}.${version.patch}`;
  return version.beta === undefined ? stable : `${stable}-beta.${version.beta}`;
}

export function versionCodeOf(version: AppVersion): number {
  const stable = version.major * 10_000 + version.minor * 100 + version.patch;
  return stable * 100 + (version.beta ?? STABLE_SLOT);
}

export function tagOf(version: AppVersion): string {
  const prefix = version.beta === undefined ? TAG_PREFIX : BETA_TAG_PREFIX;
  return `${prefix}${formatVersion(version)}`;
}

/** How far a release moves the version, as Conventional Commits call for it. */
export type ReleaseType = "major" | "minor" | "patch";

/** The stable version a release of the type makes from this one; minor and patch still stay below 100. */
export function raiseVersion(version: AppVersion, type: ReleaseType): AppVersion {
  const next =
    type === "major"
      ? { major: version.major + 1, minor: 0, patch: 0 }
      : type === "minor"
        ? { major: version.major, minor: version.minor + 1, patch: 0 }
        : { major: version.major, minor: version.minor, patch: version.patch + 1 };
  return parseVersion(formatVersion(next));
}

/** The stable version a `mobile-v1.2.3` tag names, or null for any other tag, a beta's too. */
export function versionOfTag(tag: string): AppVersion | null {
  const version = versionAfter(TAG_PREFIX, tag);
  return version?.beta === undefined ? version : null;
}

/** The beta a `mobile-beta-v1.2.3-beta.1` tag names, or null for any other tag. */
export function versionOfBetaTag(tag: string): (AppVersion & { readonly beta: number }) | null {
  const version = versionAfter(BETA_TAG_PREFIX, tag);
  return version?.beta === undefined ? null : { ...version, beta: version.beta };
}

function versionAfter(prefix: string, tag: string): AppVersion | null {
  if (!tag.startsWith(prefix)) return null;
  try {
    return parseVersion(tag.slice(prefix.length));
  } catch {
    return null;
  }
}
