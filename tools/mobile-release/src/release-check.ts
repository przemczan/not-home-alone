// The release workflow's check of the version semantic-release accepted (scripts/release/mobile-version.ts):
// it must be the one the merged bump pull request wrote, with its changelogs, and not released yet.
//
//   node tools/mobile-release/src/release-check.ts --version 1.2.3
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { appendFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { CHANGELOG_LANGUAGES, type ChangelogLanguage, changelogPath } from "./changelog.ts";
import { GRADLE_FILE, readAppVersion } from "./gradle-version.ts";
import {
  formatVersion,
  parseVersion,
  TAG_PREFIX,
  tagOf,
  VersionError,
  versionCodeOf,
} from "./version.ts";

const USAGE = "Usage: node tools/mobile-release/src/release-check.ts --version <version>";

export class ReleaseCheckError extends Error {
  override readonly name = "ReleaseCheckError";
}

/** What the release workflow goes on with. */
export interface Release {
  readonly version: string;
  readonly versionCode: number;
  readonly tag: string;
}

/**
 * The release of the requested version, once build.gradle.kts holds exactly it, both changelogs of
 * its version code exist and its tag doesn't; otherwise a ReleaseCheckError naming every problem.
 */
export function checkRelease(options: {
  readonly requested: string;
  readonly gradleText: string;
  readonly existingTags: readonly string[];
  readonly changelogExists: (language: ChangelogLanguage, versionCode: number) => boolean;
}): Release {
  let version;
  try {
    version = parseVersion(options.requested);
  } catch (error) {
    if (error instanceof VersionError) throw new ReleaseCheckError(error.message);
    throw error;
  }
  const release = {
    version: formatVersion(version),
    versionCode: versionCodeOf(version),
    tag: tagOf(version),
  };
  const problems: string[] = [];
  const current = readAppVersion(options.gradleText);
  if (current.versionName !== release.version || current.versionCode !== release.versionCode) {
    problems.push(
      `${GRADLE_FILE} has versionName "${current.versionName}" and versionCode ${current.versionCode}, ` +
        `not "${release.version}" and ${release.versionCode}: run Prepare mobile release ` +
        "and merge its pull request first",
    );
  }
  for (const language of CHANGELOG_LANGUAGES) {
    if (!options.changelogExists(language, release.versionCode)) {
      problems.push(`${changelogPath(language, release.versionCode)} is missing`);
    }
  }
  if (options.existingTags.includes(release.tag)) {
    problems.push(`${release.tag} is already released; bump to a newer version`);
  }
  if (problems.length > 0) throw new ReleaseCheckError(problems.join("\n"));
  return release;
}

async function main(): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      options: { version: { type: "string" } },
      allowPositionals: false,
      strict: true,
    }));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n${USAGE}\n`);
    return 2;
  }
  if (values.version === undefined) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const root = process.cwd();
  // Only the requested tag: the workflow fetches every tag before this runs.
  const tags = execFileSync("git", ["tag", "--list", `${TAG_PREFIX}${values.version}`], {
    cwd: root,
    encoding: "utf8",
  })
    .split("\n")
    .map((tag) => tag.trim());
  const release = checkRelease({
    requested: values.version,
    gradleText: await readFile(join(root, GRADLE_FILE), "utf8"),
    existingTags: tags,
    changelogExists: (language, code) => existsSync(join(root, changelogPath(language, code))),
  });
  const lines = `version=${release.version}\nversion_code=${release.versionCode}\ntag=${release.tag}\n`;
  process.stdout.write(lines);
  const output = process.env["GITHUB_OUTPUT"];
  if (output !== undefined && output !== "") await appendFile(output, lines);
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
