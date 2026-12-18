// Starts an app release (docs/mobile-app/releasing.md): writes the version into build.gradle.kts and
// drafts the store changelogs of its version code, for a pull request that reviews them. Prepare mobile
// release runs it with the version semantic-release works out (scripts/release/mobile-version.ts).
//
//   pnpm mobile:bump <version>
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import {
  CHANGELOG_LANGUAGES,
  changelogPath,
  draftChangelog,
  readCommitSubjects,
} from "./changelog.ts";
import { GRADLE_FILE, readAppVersion, writeAppVersion } from "./gradle-version.ts";
import { formatVersion, parseVersion, versionCodeOf } from "./version.ts";

const USAGE = "Usage: pnpm mobile:bump <version>, such as 1.2.3";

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

/**
 * Writes the version's literals and both changelog drafts under `root`, once the version is above
 * the current one in both name and code, so a changelog of an earlier release is never written
 * over. Returns the files written, from the root.
 */
export async function bumpVersion(options: {
  readonly root: string;
  readonly version: string;
  readonly subjects: readonly string[];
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

  await writeFile(gradleFile, writeAppVersion(text, version));
  const written = [GRADLE_FILE];
  for (const language of CHANGELOG_LANGUAGES) {
    const path = changelogPath(language, code);
    await mkdir(dirname(join(options.root, path)), { recursive: true });
    await writeFile(join(options.root, path), `${draftChangelog(options.subjects, language)}\n`);
    written.push(path);
  }
  return written;
}

async function main(): Promise<number> {
  let positionals;
  try {
    ({ positionals } = parseArgs({ allowPositionals: true, strict: true }));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n${USAGE}\n`);
    return 2;
  }
  const [version] = positionals;
  if (version === undefined || positionals.length !== 1) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const root = process.cwd();
  const written = await bumpVersion({ root, version, subjects: readCommitSubjects(root) });
  process.stdout.write(
    `Wrote:\n${written.map((path) => `  ${path}\n`).join("")}` +
      "Edit the changelogs, then open a pull request; once merged, run the Mobile release workflow\n",
  );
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
