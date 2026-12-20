import { isVersion } from "../protocol.ts";

interface ParsedVersion {
  readonly core: [number, number, number];
  /** The pre-release identifiers, such as `["beta", "2"]`; empty for a final release. */
  readonly prerelease: readonly string[];
}

function parse(version: string): ParsedVersion {
  if (!isVersion(version)) throw new RangeError(`${String(version)} is not X.Y.Z or X.Y.Z-beta.N`);
  const [core = "", prerelease] = version.split(/-(.*)/s);
  const [major = 0, minor = 0, patch = 0] = core.split(".").map(Number);
  return { core: [major, minor, patch], prerelease: prerelease?.split(".") ?? [] };
}

/** Whether the version is a pre-release, such as a beta's `1.4.0-beta.1`. */
export function isPrerelease(version: string): boolean {
  return parse(version).prerelease.length > 0;
}

const NUMERIC = /^\d+$/;

/** SemVer 2.0.0 §11.4: numbers by value and below words, words by ASCII order. */
function compareIdentifiers(left: string, right: string): number {
  const leftNumeric = NUMERIC.test(left);
  const rightNumeric = NUMERIC.test(right);
  if (leftNumeric && rightNumeric) return Number(left) - Number(right);
  if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1;
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

/**
 * Below zero when `left` is older than `right`, zero when equal, above zero when newer, by SemVer's
 * precedence: a beta is older than its final release, and `beta.2` is newer than `beta.1`.
 */
export function compareVersions(left: string, right: string): number {
  const a = parse(left);
  const b = parse(right);
  for (let index = 0; index < 3; index += 1) {
    const difference = (a.core[index] ?? 0) - (b.core[index] ?? 0);
    if (difference !== 0) return difference;
  }
  // A final release, with no pre-release part, is newer than any of its pre-releases.
  if (a.prerelease.length === 0 || b.prerelease.length === 0) {
    return Math.sign(b.prerelease.length - a.prerelease.length);
  }
  const length = Math.min(a.prerelease.length, b.prerelease.length);
  for (let index = 0; index < length; index += 1) {
    const difference = compareIdentifiers(a.prerelease[index] ?? "", b.prerelease[index] ?? "");
    if (difference !== 0) return difference;
  }
  return a.prerelease.length - b.prerelease.length;
}
