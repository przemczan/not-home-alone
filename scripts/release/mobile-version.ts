/**
 * Works out the app's version with semantic-release (mobile-release-config.ts), in a dry run that
 * never tags: the tag is made by Mobile release's publish job, on the commit it checked
 * (docs/mobile-app/decisions/0024-app-releases.md).
 *
 * - `next`, for Prepare mobile release: the version the bump pull request writes. It starts from
 *   the newer of the last `mobile-v` release and the version in build.gradle.kts, so it is never
 *   below either, also before the first release or while a merged bump waits for its release.
 * - `check`, for Mobile release: the version in build.gradle.kts, once it is above the last release
 *   by at least what the commits since it call for, so a feature merged after a patch bump stops
 *   the release until the bump is prepared again.
 *
 * Each writes `version=<version>` to the step's outputs; `next` writes `version=` when no app commit
 * calls for a release.
 *
 *   node scripts/release/mobile-version.ts next|check
 */
import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import semanticRelease from "semantic-release";
import { GRADLE_FILE, readAppVersion } from "../../tools/mobile-release/src/gradle-version.ts";
import {
  type AppVersion,
  formatVersion,
  parseVersion,
  raiseVersion,
  type ReleaseType,
  tagOf,
  versionCodeOf,
} from "../../tools/mobile-release/src/version.ts";
import { mobileReleaseConfig } from "./mobile-release-config.ts";

const USAGE = "Usage: node scripts/release/mobile-version.ts next|check";

export class MobileVersionError extends Error {
  override readonly name = "MobileVersionError";
}

/** What semantic-release found on main, and what build.gradle.kts holds. */
export interface AppReleaseState {
  /** The version in build.gradle.kts. */
  readonly current: AppVersion;
  /** The last `mobile-v` release, or null before the first. */
  readonly lastReleased: AppVersion | null;
  /** What the app's commits since the last release call for, or null for no release. */
  readonly releaseType: ReleaseType | null;
}

function isAbove(version: AppVersion, other: AppVersion): boolean {
  return versionCodeOf(version) > versionCodeOf(other);
}

/** The version the bump pull request writes, or null when no app commit calls for a release. */
export function nextVersion(state: AppReleaseState): AppVersion | null {
  if (state.releaseType === null) return null;
  const base =
    state.lastReleased !== null && isAbove(state.lastReleased, state.current)
      ? state.lastReleased
      : state.current;
  return raiseVersion(base, state.releaseType);
}

/** The version to release, build.gradle.kts's, or a MobileVersionError naming why it isn't one. */
export function checkVersion(state: AppReleaseState): AppVersion {
  const current = formatVersion(state.current);
  const prepareAgain = "run Prepare mobile release and merge its pull request first";
  const since = state.lastReleased === null ? "" : ` since ${tagOf(state.lastReleased)}`;
  if (state.releaseType === null) {
    throw new MobileVersionError(`No app commit${since} calls for a release`);
  }
  if (state.lastReleased === null) return state.current;
  if (!isAbove(state.current, state.lastReleased)) {
    throw new MobileVersionError(
      `${GRADLE_FILE} holds ${current}, already released as ${tagOf(state.lastReleased)}: ${prepareAgain}`,
    );
  }
  const least = raiseVersion(state.lastReleased, state.releaseType);
  if (isAbove(least, state.current)) {
    throw new MobileVersionError(
      `The app's commits${since} call for a ${state.releaseType} release, at least ` +
        `${formatVersion(least)}, but ${GRADLE_FILE} holds ${current}: ${prepareAgain}`,
    );
  }
  return state.current;
}

/** A release type the app's version can take; commit-analyzer never gives a prerelease one. */
function appReleaseType(type: string): ReleaseType {
  if (type === "major" || type === "minor" || type === "patch") return type;
  throw new MobileVersionError(
    `semantic-release called for a ${type} release, which the app has none of`,
  );
}

/** semantic-release's dry run of main, checked out in `root`. */
async function readState(root: string): Promise<AppReleaseState> {
  const gradle = readAppVersion(readFileSync(join(root, GRADLE_FILE), "utf8"));
  const result = await semanticRelease(
    { ...mobileReleaseConfig, dryRun: true },
    {
      cwd: root,
      // The workflows check out main whichever branch they were started from; semantic-release
      // takes the branch from GITHUB_REF, and releases from main only.
      env: { ...process.env, GITHUB_REF: "refs/heads/main" },
    },
  );
  // No result: no app commit since the last release calls for one.
  const lastVersion = result === false ? "" : result.lastRelease.version;
  return {
    current: parseVersion(gradle.versionName),
    lastReleased:
      lastVersion === undefined || lastVersion === "" ? null : parseVersion(lastVersion),
    releaseType: result === false ? null : appReleaseType(result.nextRelease.type),
  };
}

async function main(): Promise<number> {
  const [mode, ...rest] = process.argv.slice(2);
  if ((mode !== "next" && mode !== "check") || rest.length > 0) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const state = await readState(process.cwd());
  const version = mode === "next" ? nextVersion(state) : checkVersion(state);
  const line = `version=${version === null ? "" : formatVersion(version)}\n`;
  process.stdout.write(line);
  const output = process.env["GITHUB_OUTPUT"];
  if (output !== undefined && output !== "") appendFileSync(output, line);
  return 0;
}

if (import.meta.main) {
  try {
    process.exitCode = await main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
