// Writes the files of an app release's commit (docs/mobile-app/releasing.md): the version into
// build.gradle.kts and the store changelogs of its version code, the ones Release gives or else drafts
// from the app's commits. Release runs it on main's HEAD with the version scripts/release/app-versions.ts
// works out, and tags the commit it makes mobile-v<version>; that commit never lands on main.
//
//   node tools/mobile-release/src/bump.ts --version <version> [--changelog-en <text>] [--changelog-pl <text>]
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import {
  CHANGELOG_LANGUAGES,
  CHANGELOG_LIMIT,
  type ChangelogLanguage,
  changelogPath,
  draftChangelog,
  readCommitSubjects,
} from "./changelog.ts";
import { GRADLE_FILE, readAppVersion, writeAppVersion } from "./gradle-version.ts";
import { formatVersion, parseVersion, versionCodeOf } from "./version.ts";

const USAGE =
  "Usage: node tools/mobile-release/src/bump.ts --version <version> " +
  "[--changelog-en <text>] [--changelog-pl <text>]";

export class BumpError extends Error {
  override readonly name = "BumpError";
}

/** Compares version names as versions, so 1.10.0 is above 1.9.0. */
function isHigherName(next: string, current: string): boolean {
  const a = next.split(".").map(Number);
  const b = current.split(".").map(Number);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

/** A changelog given by hand, trimmed, or a BumpError when Play would refuse it. */
function givenChangelog(language: ChangelogLanguage, text: string): string {
  const changelog = text.trim();
  if (changelog.length > CHANGELOG_LIMIT) {
    throw new BumpError(
      `The ${language} changelog has ${changelog.length} characters; Play takes at most ${CHANGELOG_LIMIT}`,
    );
  }
  return changelog;
}

/**
 * Writes the version's literals and both changelogs under `root`, once the version is above the
 * current one in both name and code, so a changelog of an earlier release is never written over.
 * A language with no changelog given, or an empty one, gets a draft from the commits' subjects.
 * Returns the files written, from the root.
 */
export async function bumpVersion(options: {
  readonly root: string;
  readonly version: string;
  readonly subjects: readonly string[];
  readonly changelogs?: Partial<Record<ChangelogLanguage, string>>;
}): Promise<string[]> {
  const version = parseVersion(options.version);
  const gradleFile = join(options.root, GRADLE_FILE);
  const text = await readFile(gradleFile, "utf8");
  const current = readAppVersion(text);
  const code = versionCodeOf(version);
  const name = formatVersion(version);
  if (code <= current.versionCode || !isHigherName(name, current.versionName)) {
    throw new BumpError(
      `${name} (version code ${code}) must be above the current version ${current.versionName} ` +
        `(version code ${current.versionCode})`,
    );
  }

  const changelogs = CHANGELOG_LANGUAGES.map((language) => {
    const given = givenChangelog(language, options.changelogs?.[language] ?? "");
    return { language, text: given === "" ? draftChangelog(options.subjects, language) : given };
  });

  await writeFile(gradleFile, writeAppVersion(text, version));
  const written = [GRADLE_FILE];
  for (const { language, text: changelog } of changelogs) {
    const path = changelogPath(language, code);
    await mkdir(dirname(join(options.root, path)), { recursive: true });
    await writeFile(join(options.root, path), `${changelog}\n`);
    written.push(path);
  }
  return written;
}

/**
 * A changelog as Release's one-line input gives it: `\n` starts a new line, as a store changelog's
 * bullets need.
 */
export function changelogOfInput(input: string): string {
  return input.replaceAll("\\n", "\n");
}

async function main(): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        version: { type: "string" },
        "changelog-en": { type: "string" },
        "changelog-pl": { type: "string" },
      },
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
  const written = await bumpVersion({
    root,
    version: values.version,
    subjects: readCommitSubjects(root),
    changelogs: {
      "en-US": changelogOfInput(values["changelog-en"] ?? ""),
      "pl-PL": changelogOfInput(values["changelog-pl"] ?? ""),
    },
  });
  process.stdout.write(`Wrote:\n${written.map((path) => `  ${path}\n`).join("")}`);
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
