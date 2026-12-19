/**
 * Works out the versions of a release (docs/installation/decisions/0025-one-release-for-both-apps.md):
 * the web app's and the mobile app's, each from its own tags and from the Conventional Commits that
 * touched its own folders since its last release. Only an app whose commits call for a release is
 * bumped; the other keeps its version, and the release carries the files of the release that holds it.
 *
 * The tags are read with `git tag --list`, never `git tag --merged`: the mobile app's tag sits on a
 * release commit that is a child of main's HEAD and is never pushed to main
 * (tools/mobile-release/src/bump.ts). The commits since a tag are those since where it meets main.
 *
 * Writes to the step's outputs:
 * - `commit`: the main commit it read;
 * - `release`: `true` when at least one app is bumped, else `false`;
 * - `web_version`, `web_bumped`, `web_from`: the web app's version, whether it is bumped, and, when it
 *   isn't, the release tag whose web files the release carries; likewise `mobile_*`;
 * - `tag`: the release's tag, `web-<version>_mobile-<version>`.
 *
 *   node scripts/release/app-versions.ts
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { analyzeCommits } from "@semantic-release/commit-analyzer";
import { APP_PATHS } from "../../tools/mobile-release/src/changelog.ts";
import { GRADLE_FILE, readAppVersion } from "../../tools/mobile-release/src/gradle-version.ts";
import {
  parseVersion as parseMobileVersion,
  TAG_PREFIX as MOBILE_TAG_PREFIX,
} from "../../tools/mobile-release/src/version.ts";

/** The two apps a release carries. */
export const APPS = ["web", "mobile"] as const;
export type App = (typeof APPS)[number];

export type ReleaseType = "major" | "minor" | "patch";

export class AppVersionsError extends Error {
  override readonly name = "AppVersionsError";
}

/** A released version, X.Y.Z with no prerelease part. */
export interface Version {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function parseVersion(text: string): Version | null {
  const match = VERSION.exec(text);
  if (match === null) return null;
  const [major = 0, minor = 0, patch = 0] = match.slice(1).map(Number);
  return { major, minor, patch };
}

export function formatVersion(version: Version): string {
  return `${version.major}.${version.minor}.${version.patch}`;
}

function compareVersions(a: Version, b: Version): number {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch;
}

export function raiseVersion(version: Version, type: ReleaseType): Version {
  if (type === "major") return { major: version.major + 1, minor: 0, patch: 0 };
  if (type === "minor") return { major: version.major, minor: version.minor + 1, patch: 0 };
  return { ...version, patch: version.patch + 1 };
}

/** How one app is released: its own tags, the folders its commits touch, and its first version. */
interface AppStream {
  readonly tagPrefix: string;
  /** git pathspecs of the app's folders. */
  readonly paths: readonly string[];
  /** The version of its first release, before it has a tag. */
  readonly firstVersion: (root: string, type: ReleaseType) => Version;
  /** Refuses a version the app can't take, such as a mobile minor of 100. */
  readonly check: (version: Version) => void;
}

/**
 * The web app is everything but the mobile app, its release tools and the docs, so a change to the
 * shared contracts or translations releases both apps.
 */
const WEB_PATHS = [
  ".",
  ":(exclude)apps/mobile",
  ":(exclude)tools/mobile-release",
  ":(exclude)docs",
];

export const STREAMS: Record<App, AppStream> = {
  web: {
    tagPrefix: "v",
    paths: WEB_PATHS,
    firstVersion: () => ({ major: 1, minor: 0, patch: 0 }),
    check: () => undefined,
  },
  mobile: {
    tagPrefix: MOBILE_TAG_PREFIX,
    paths: APP_PATHS,
    // Before the first release, from the literals build.gradle.kts holds.
    firstVersion: (root, type) => {
      const { versionName } = readAppVersion(readFileSync(join(root, GRADLE_FILE), "utf8"));
      return raiseVersion(parseMobileVersion(versionName), type);
    },
    check: (version) => {
      parseMobileVersion(formatVersion(version));
    },
  },
};

/** The tag of a release that carries both apps. */
export function releaseTagOf(web: Version, mobile: Version): string {
  return `web-${formatVersion(web)}_mobile-${formatVersion(mobile)}`;
}

const RELEASE_TAG = /^web-(\d+\.\d+\.\d+)_mobile-(\d+\.\d+\.\d+)$/;

/** The app versions a release tag names, or null for any other tag. */
export function versionsOfReleaseTag(tag: string): Record<App, Version> | null {
  const match = RELEASE_TAG.exec(tag);
  const web = parseVersion(match?.[1] ?? "");
  const mobile = parseVersion(match?.[2] ?? "");
  return web === null || mobile === null ? null : { web, mobile };
}

/** The app's last release, the highest of its own tags; prereleases such as v1.0.0-rc.1 don't count. */
export function lastRelease(
  app: App,
  tags: readonly string[],
): { readonly tag: string; readonly version: Version } | null {
  const { tagPrefix } = STREAMS[app];
  let last: { tag: string; version: Version } | null = null;
  for (const tag of tags) {
    const version = tag.startsWith(tagPrefix) ? parseVersion(tag.slice(tagPrefix.length)) : null;
    if (version !== null && (last === null || compareVersions(version, last.version) > 0)) {
      last = { tag, version };
    }
  }
  return last;
}

/**
 * The release whose files carry the app at this version: the newest release tag naming it, or,
 * before the first release of both apps together, the app's own release from when each had its own.
 */
export function releaseHolding(app: App, version: Version, tags: readonly string[]): string {
  let holding: { tag: string; versions: Record<App, Version> } | null = null;
  for (const tag of tags) {
    const versions = versionsOfReleaseTag(tag);
    if (versions === null || compareVersions(versions[app], version) !== 0) continue;
    const other = app === "web" ? "mobile" : "web";
    if (holding === null || compareVersions(versions[other], holding.versions[other]) > 0) {
      holding = { tag, versions };
    }
  }
  return holding?.tag ?? `${STREAMS[app].tagPrefix}${formatVersion(version)}`;
}

/** What the release does with one app. */
export interface AppPlan {
  readonly version: Version;
  readonly bumped: boolean;
  /** For an app that isn't bumped: the release whose files the release carries. */
  readonly from: string | null;
}

export interface ReleasePlan {
  readonly commit: string;
  readonly web: AppPlan;
  readonly mobile: AppPlan;
  /** Null when neither app is bumped: there is nothing to release. */
  readonly tag: string | null;
}

function git(root: string, args: readonly string[]): string {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

export interface Commit {
  readonly hash: string;
  readonly message: string;
}

/** The commits since `tag` met HEAD (every commit before the first release) that touched the paths. */
function commitsSince(root: string, tag: string | null, paths: readonly string[]): Commit[] {
  const range = tag === null ? "HEAD" : `${git(root, ["merge-base", tag, "HEAD"]).trim()}..HEAD`;
  return git(root, ["log", "--format=%H%x1f%B%x1e", range, "--", ...paths])
    .split("\x1e")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "")
    .map((entry) => {
      const [hash = "", message = ""] = entry.split("\x1f");
      return { hash, message };
    });
}

/** What the commits call for, as commit-analyzer reads Conventional Commits. */
async function releaseTypeOf(
  root: string,
  commits: readonly Commit[],
): Promise<ReleaseType | null> {
  const type = await analyzeCommits(
    { preset: "conventionalcommits" },
    { commits, cwd: root, logger: { log: () => undefined } },
  );
  if (type === null || type === "major" || type === "minor" || type === "patch") return type;
  throw new AppVersionsError(`The commits call for a ${type} release, which no app has`);
}

/** Every tag of the checkout in `root`. */
export function readTags(root: string): string[] {
  return git(root, ["tag", "--list"])
    .split("\n")
    .map((tag) => tag.trim())
    .filter((tag) => tag !== "");
}

/** The app's commits since its last release, newest first. */
export function appCommits(root: string, app: App, tags: readonly string[]): Commit[] {
  return commitsSince(root, lastRelease(app, tags)?.tag ?? null, STREAMS[app].paths);
}

async function planApp(root: string, app: App, tags: readonly string[]): Promise<AppPlan> {
  const stream = STREAMS[app];
  const last = lastRelease(app, tags);
  const type = await releaseTypeOf(root, appCommits(root, app, tags));
  if (type === null) {
    if (last === null) {
      throw new AppVersionsError(
        `The ${app} app has never been released, and none of its commits calls for a release`,
      );
    }
    return { version: last.version, bumped: false, from: releaseHolding(app, last.version, tags) };
  }
  const version =
    last === null ? stream.firstVersion(root, type) : raiseVersion(last.version, type);
  stream.check(version);
  return { version, bumped: true, from: null };
}

/** The release of main's HEAD, checked out with every tag in `root`. */
export async function planRelease(root: string): Promise<ReleasePlan> {
  const tags = readTags(root);
  const web = await planApp(root, "web", tags);
  const mobile = await planApp(root, "mobile", tags);
  return {
    commit: git(root, ["rev-parse", "HEAD"]).trim(),
    web,
    mobile,
    tag: web.bumped || mobile.bumped ? releaseTagOf(web.version, mobile.version) : null,
  };
}

/** The plan as the workflow's step outputs. */
export function outputLines(plan: ReleasePlan): string[] {
  const appLines = (app: App): string[] => [
    `${app}_version=${formatVersion(plan[app].version)}`,
    `${app}_bumped=${String(plan[app].bumped)}`,
    `${app}_from=${plan[app].from ?? ""}`,
  ];
  return [
    `commit=${plan.commit}`,
    `release=${String(plan.tag !== null)}`,
    ...appLines("web"),
    ...appLines("mobile"),
    `tag=${plan.tag ?? ""}`,
  ];
}

async function main(): Promise<void> {
  const lines = outputLines(await planRelease(process.cwd())).join("\n");
  process.stdout.write(`${lines}\n`);
  const output = process.env["GITHUB_OUTPUT"];
  if (output !== undefined && output !== "") appendFileSync(output, `${lines}\n`);
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
