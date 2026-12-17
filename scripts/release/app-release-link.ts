// Adds a line to a server release's notes linking to the newest app release, `mobile-v<version>`.
// Server releases carry no APK: the app ships in its own releases (docs/mobile-app/decisions/0024-app-releases.md).
// Built-in modules only, so the publish job runs it with no install; it calls the GitHub CLI.
//
//   node scripts/release/app-release-link.ts --tag v1.2.3 --repository owner/repo
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";

const USAGE =
  "Usage: node scripts/release/app-release-link.ts --tag <v1.2.3> --repository <owner/repo>";
const APP_TAG = /^mobile-v(\d+)\.(\d+)\.(\d+)$/;
const LINK_PREFIX = "**Android app:**";

/** A release as `gh release list --json tagName,isDraft,isPrerelease` lists it. */
export interface ListedRelease {
  readonly tagName: string;
  readonly isDraft: boolean;
  readonly isPrerelease: boolean;
}

function versionParts(tag: string): readonly number[] | null {
  const match = APP_TAG.exec(tag);
  return match === null ? null : match.slice(1).map(Number);
}

function compareParts(left: readonly number[], right: readonly number[]): number {
  for (const [index, part] of left.entries()) {
    const difference = part - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/** The tag of the highest published app release, or null when there is none yet. */
export function newestAppTag(releases: readonly ListedRelease[]): string | null {
  let newest: { tag: string; parts: readonly number[] } | null = null;
  for (const release of releases) {
    if (release.isDraft || release.isPrerelease) continue;
    const parts = versionParts(release.tagName);
    if (parts === null) continue;
    if (newest === null || compareParts(parts, newest.parts) > 0) {
      newest = { tag: release.tagName, parts };
    }
  }
  return newest?.tag ?? null;
}

/** The notes with one link line at the end, replacing an earlier one, so a re-run doesn't repeat it. */
export function notesWithAppLink(notes: string, repository: string, appTag: string | null): string {
  const kept = notes
    .split("\n")
    .filter((line) => !line.startsWith(LINK_PREFIX))
    .join("\n")
    .trimEnd();
  const line =
    appTag === null
      ? `${LINK_PREFIX} no app release yet.`
      : `${LINK_PREFIX} the newest app release is [${appTag}](https://github.com/${repository}/releases/tag/${appTag}).`;
  return `${kept}\n\n${line}\n`;
}

function gh(args: readonly string[], input?: string): string {
  return execFileSync("gh", args, { encoding: "utf8", input, stdio: ["pipe", "pipe", "inherit"] });
}

function isListedRelease(value: unknown): value is ListedRelease {
  return (
    typeof value === "object" &&
    value !== null &&
    "tagName" in value &&
    typeof value.tagName === "string" &&
    "isDraft" in value &&
    typeof value.isDraft === "boolean" &&
    "isPrerelease" in value &&
    typeof value.isPrerelease === "boolean"
  );
}

function main(): number {
  let values;
  try {
    ({ values } = parseArgs({
      options: { tag: { type: "string" }, repository: { type: "string" } },
      strict: true,
    }));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n${USAGE}\n`);
    return 2;
  }
  const { tag, repository } = values;
  if (tag === undefined || repository === undefined) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const listed: unknown = JSON.parse(
    gh([
      "release",
      "list",
      "--repo",
      repository,
      "--limit",
      "1000",
      "--json",
      "tagName,isDraft,isPrerelease",
    ]),
  );
  if (!Array.isArray(listed) || !listed.every(isListedRelease)) {
    throw new Error("gh release list answered something other than a list of releases");
  }
  const appTag = newestAppTag(listed);
  const notes = gh([
    "release",
    "view",
    tag,
    "--repo",
    repository,
    "--json",
    "body",
    "--jq",
    ".body",
  ]);
  gh(
    ["release", "edit", tag, "--repo", repository, "--notes-file", "-"],
    notesWithAppLink(notes, repository, appTag),
  );
  process.stdout.write(`Linked ${tag} to ${appTag ?? "no app release yet"}\n`);
  return 0;
}

if (import.meta.main) {
  try {
    process.exitCode = main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
