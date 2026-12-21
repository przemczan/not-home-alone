/**
 * Fails when a migration that shipped in a release is renamed, renumbered or has its SQL changed
 * (docs/architecture/migrations.md#a-tag-that-has-run-never-changes). It compares HEAD's
 * migration journal and SQL files, as they are in the working tree, with every v* release tag
 * reachable from HEAD. A beta's migration may still move idx when its branch merges
 * (docs/architecture/decisions/0021-migration-tags-and-snapshot-chain.md), so only a stable
 * release's idx is binding. It also holds every new migration to the timestamp tags of ADR 0021.
 *
 * Only tags reachable from HEAD count: a beta of a branch that never merged doesn't bind main, and
 * the pre-update guard refuses an update of any instance that ran it.
 *
 * Usage: node scripts/check-released-migrations.ts [repository root]
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export const MIGRATIONS_FOLDER = "apps/server/drizzle";
const JOURNAL_PATH = `${MIGRATIONS_FOLDER}/meta/_journal.json`;

/** The idx of the last migration with a legacy `0000_` tag; every later one has a timestamp tag. */
export const LAST_LEGACY_IDX = 63;
export const TIMESTAMP_TAG = /^\d{14}_[a-z0-9_]+$/;

/** A release tag of the server: v1.24.0, or v1.24.0-beta.1 for a pre-release. */
const RELEASE_TAG = /^v\d+\.\d+\.\d+(-[\w.]+)?$/;

/**
 * Released migrations that were renamed before this check existed, by tag, each with why. The
 * location betas were cut from initiative/location-build, whose 0058–0060 became 0060–0062 when
 * the branch merged into main (fdd4292e); an instance that ran one of them resets its database
 * (docs/architecture/migrations.md#a-test-instance-from-before-timestamp-tags).
 */
export const KNOWN_EXCEPTIONS: ReadonlyMap<string, string> = new Map([
  ["0058_location", "location beta, merged into main as 0060_location"],
  ["0059_location_hosted_map", "location beta, merged into main as 0061_location_hosted_map"],
  ["0060_calendar_place_links", "location beta, merged into main as 0062_calendar_place_links"],
]);

export interface JournalEntry {
  readonly idx: number;
  readonly tag: string;
}

/** The migrations at one commit: the journal's entries, and each SQL file's git blob id by tag. */
export interface Migrations {
  readonly entries: readonly JournalEntry[];
  readonly sqlBlobs: ReadonlyMap<string, string>;
}

export interface Release extends Migrations {
  readonly name: string;
  readonly prerelease: boolean;
}

export type Problem =
  | { readonly kind: "missing"; readonly release: string; readonly tag: string }
  | {
      readonly kind: "renumbered";
      readonly release: string;
      readonly tag: string;
      readonly releasedIdx: number;
      readonly headIdx: number;
    }
  | { readonly kind: "changed"; readonly release: string; readonly tag: string }
  | { readonly kind: "legacy-tag"; readonly tag: string; readonly idx: number };

export interface CheckInput {
  readonly head: Migrations;
  readonly releases: readonly Release[];
  readonly exceptions?: ReadonlyMap<string, string>;
}

function releaseProblems(head: Migrations, release: Release): Problem[] {
  const headIdx = new Map(head.entries.map((entry) => [entry.tag, entry.idx]));
  return release.entries.flatMap((entry): Problem[] => {
    const idx = headIdx.get(entry.tag);
    if (idx === undefined) return [{ kind: "missing", release: release.name, tag: entry.tag }];
    const problems: Problem[] = [];
    if (!release.prerelease && idx !== entry.idx) {
      problems.push({
        kind: "renumbered",
        release: release.name,
        tag: entry.tag,
        releasedIdx: entry.idx,
        headIdx: idx,
      });
    }
    if (head.sqlBlobs.get(entry.tag) !== release.sqlBlobs.get(entry.tag)) {
      problems.push({ kind: "changed", release: release.name, tag: entry.tag });
    }
    return problems;
  });
}

function legacyTagProblems(head: Migrations): Problem[] {
  return head.entries
    .filter((entry) => entry.idx > LAST_LEGACY_IDX && !TIMESTAMP_TAG.test(entry.tag))
    .map((entry) => ({ kind: "legacy-tag", tag: entry.tag, idx: entry.idx }));
}

/** Every way HEAD's migrations break what the releases shipped, known exceptions left out. */
export function checkReleasedMigrations({
  head,
  releases,
  exceptions = KNOWN_EXCEPTIONS,
}: CheckInput): Problem[] {
  const released = releases
    .flatMap((release) => releaseProblems(head, release))
    .filter((problem) => !exceptions.has(problem.tag));
  return [...released, ...legacyTagProblems(head)];
}

export function formatProblem(problem: Problem): string {
  switch (problem.kind) {
    case "missing":
      return `${problem.release}: ${problem.tag} is missing from HEAD's journal (renamed or removed)`;
    case "renumbered":
      return `${problem.release}: ${problem.tag} renumbered from idx ${problem.releasedIdx} to ${problem.headIdx}`;
    case "changed":
      return `${problem.release}: ${problem.tag} changed SQL`;
    case "legacy-tag":
      return `HEAD: ${problem.tag} (idx ${problem.idx}) needs a timestamp tag, YYYYMMDDHHMMSS_name`;
    default:
      return problem satisfies never;
  }
}

/** The entries of a drizzle-kit `_journal.json`, given its text. */
export function parseJournal(text: string): JournalEntry[] {
  const journal: unknown = JSON.parse(text);
  const entries =
    typeof journal === "object" && journal !== null && "entries" in journal
      ? journal.entries
      : undefined;
  if (!Array.isArray(entries)) throw new Error("The migration journal has no entries list.");
  return entries.map((entry: unknown) => {
    if (
      typeof entry !== "object" ||
      entry === null ||
      !("idx" in entry) ||
      !("tag" in entry) ||
      typeof entry.idx !== "number" ||
      typeof entry.tag !== "string"
    ) {
      throw new Error(
        `A migration journal entry has no number idx or text tag: ${JSON.stringify(entry)}`,
      );
    }
    return { idx: entry.idx, tag: entry.tag };
  });
}

/** The release a tag names, or null for a tag that is no server release (mobile, web, …). */
export function releaseOfTag(name: string): { name: string; prerelease: boolean } | null {
  const match = RELEASE_TAG.exec(name);
  return match === null ? null : { name, prerelease: match[1] !== undefined };
}

/**
 * The server releases among tags, one per commit: where a stable release and a pre-release share
 * a commit they ship the same migrations, so the stable one, with its binding idx, is kept.
 */
export function releasesByCommit(
  tags: readonly { name: string; commit: string }[],
): { name: string; prerelease: boolean; commit: string }[] {
  const byCommit = new Map<string, { name: string; prerelease: boolean; commit: string }>();
  for (const tag of tags) {
    const release = releaseOfTag(tag.name);
    if (release === null) continue;
    const kept = byCommit.get(tag.commit);
    if (kept === undefined || (kept.prerelease && !release.prerelease)) {
      byCommit.set(tag.commit, { ...release, commit: tag.commit });
    }
  }
  return [...byCommit.values()];
}

function git(root: string, args: readonly string[]): string {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

const sqlTag = (fileName: string): string => fileName.slice(0, -".sql".length);

/** The v* tags reachable from HEAD, each with the commit it points at. */
function reachableTags(root: string): { name: string; commit: string }[] {
  return git(root, [
    "for-each-ref",
    "--merged",
    "HEAD",
    "--format=%(refname:short)%00%(objectname)%00%(*objectname)",
    "refs/tags/v*",
  ])
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => {
      const [name = "", tagObject = "", peeledCommit = ""] = line.split("\0");
      // An annotated tag peels to its commit; a lightweight tag is the commit itself.
      return { name, commit: peeledCommit === "" ? tagObject : peeledCommit };
    });
}

/** The migrations a commit has: its journal's entries and its SQL files' blob ids. */
function migrationsAt(root: string, commit: string): Migrations {
  const listing = git(root, ["ls-tree", "-z", commit, "--", `${MIGRATIONS_FOLDER}/`, JOURNAL_PATH]);
  const sqlBlobs = new Map<string, string>();
  let journalBlob: string | undefined;
  for (const line of listing.split("\0")) {
    const [meta = "", filePath = ""] = line.split("\t");
    const blob = meta.split(" ")[2];
    if (blob === undefined) continue;
    if (filePath === JOURNAL_PATH) journalBlob = blob;
    else if (filePath.endsWith(".sql")) sqlBlobs.set(sqlTag(path.posix.basename(filePath)), blob);
  }
  const entries =
    journalBlob === undefined ? [] : parseJournal(git(root, ["cat-file", "blob", journalBlob]));
  return { entries, sqlBlobs };
}

/** HEAD's migrations as the working tree has them, so an uncommitted edit counts too. */
function workingTreeMigrations(root: string): Migrations {
  const folder = path.join(root, MIGRATIONS_FOLDER);
  const sqlFiles = readdirSync(folder).filter((file) => file.endsWith(".sql"));
  const blobs =
    sqlFiles.length === 0
      ? []
      : git(root, ["hash-object", "--", ...sqlFiles.map((file) => path.join(folder, file))])
          .trim()
          .split("\n");
  return {
    entries: parseJournal(readFileSync(path.join(root, JOURNAL_PATH), "utf8")),
    sqlBlobs: new Map(sqlFiles.map((file, index) => [sqlTag(file), blobs[index] ?? ""])),
  };
}

function main(): void {
  const root = path.resolve(process.argv[2] ?? ".");
  const releases = releasesByCommit(reachableTags(root)).map((release) => ({
    ...release,
    ...migrationsAt(root, release.commit),
  }));
  if (releases.length === 0) {
    console.log("No v* release tag is reachable from HEAD, so no released migration was compared.");
  }
  const problems = checkReleasedMigrations({ head: workingTreeMigrations(root), releases });
  if (problems.length > 0) {
    console.error(problems.map(formatProblem).join("\n"));
    console.error(
      "\nA released migration's tag and SQL never change, nor a stable release's idx; a new migration has a timestamp tag (docs/architecture/migrations.md).",
    );
    process.exitCode = 1;
  }
}

if (import.meta.main) {
  main();
}
