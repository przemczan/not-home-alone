// Drafts the store changelog ("What's new") of a release from the Conventional Commits subjects
// since the last app release. The draft is what Release ships when it is given no changelog of its own.
import { execFileSync } from "node:child_process";
import { type AppVersion, TAG_PREFIX, versionCodeOf, versionOfTag } from "./version.ts";

/** The store listing's languages, as fastlane names their folders. */
export const CHANGELOG_LANGUAGES = ["en-US", "pl-PL"] as const;
export type ChangelogLanguage = (typeof CHANGELOG_LANGUAGES)[number];

/** Google Play's limit on a release's notes, per language. */
export const CHANGELOG_LIMIT = 500;

/**
 * git pathspecs of the paths whose commits change what the released Android app does. The iPhone app is
 * built from the same folder but never released, so a commit to its own files alone counts for nothing.
 */
export const APP_PATHS = [
  "apps/mobile",
  "packages/contracts",
  "packages/translations",
  ":(exclude)apps/mobile/iosApp",
  ":(exclude)apps/mobile/shared/src/iosMain",
  ":(exclude,glob)apps/mobile/scripts/ios-*",
] as const;

interface Wording {
  readonly added: string;
  readonly fixed: string;
  readonly nothing: string;
}

const WORDING: Record<ChangelogLanguage, Wording> = {
  "en-US": { added: "New:", fixed: "Fixed:", nothing: "Small improvements and fixes." },
  "pl-PL": { added: "Nowości:", fixed: "Poprawki:", nothing: "Drobne poprawki i ulepszenia." },
};

const SUBJECT = /^(feat|fix)(?:\([^)]*\))?!?:\s*(\S.*)$/;
const MORE = "• …";

interface Entry {
  readonly kind: "feat" | "fix";
  readonly text: string;
}

function entryOf(subject: string): Entry | null {
  const match = SUBJECT.exec(subject.trim());
  const kind = match?.[1];
  const text = match?.[2]?.trim();
  if ((kind !== "feat" && kind !== "fix") || text === undefined) return null;
  return { kind, text: text.charAt(0).toUpperCase() + text.slice(1) };
}

function render(entries: readonly Entry[], wording: Wording, more: boolean): string {
  const sections = [
    { heading: wording.added, kind: "feat" },
    { heading: wording.fixed, kind: "fix" },
  ]
    .map(({ heading, kind }) => {
      const bullets = entries
        .filter((entry) => entry.kind === kind)
        .map((entry) => `• ${entry.text}`);
      return bullets.length === 0 ? null : [heading, ...bullets].join("\n");
    })
    .filter((section) => section !== null);
  const text = sections.join("\n\n");
  return more ? `${text}\n${MORE}` : text;
}

/**
 * The changelog of the commits' features and fixes, at most CHANGELOG_LIMIT characters. The pl-PL
 * draft keeps the commits' English text under Polish headings: a Polish changelog is given to
 * Release by hand.
 */
export function draftChangelog(subjects: readonly string[], language: ChangelogLanguage): string {
  const wording = WORDING[language];
  const byKey = new Map<string, Entry>();
  for (const entry of subjects.map(entryOf)) {
    const key = entry === null ? null : `${entry.kind}:${entry.text}`;
    if (entry !== null && key !== null && !byKey.has(key)) byKey.set(key, entry);
  }
  const all = [...byKey.values()];
  // Features first, then fixes, so dropping from the end drops fixes first.
  const ordered = [
    ...all.filter((entry) => entry.kind === "feat"),
    ...all.filter((entry) => entry.kind === "fix"),
  ];
  if (ordered.length === 0) return wording.nothing;
  for (let kept = ordered.length; kept > 0; kept -= 1) {
    const text = render(ordered.slice(0, kept), wording, kept < ordered.length);
    if (text.length <= CHANGELOG_LIMIT) return text;
  }
  // Not even one bullet fits: rare enough that the neutral line will do until someone edits it.
  return wording.nothing;
}

/** The fastlane changelog file of a version code, from the repository's root. */
export function changelogPath(language: ChangelogLanguage, versionCode: number): string {
  return `apps/mobile/fastlane/metadata/android/${language}/changelogs/${versionCode}.txt`;
}

/** The newest `mobile-v` tag by version, or null when there is none. */
export function newestTag(tags: readonly string[]): string | null {
  let newest: { tag: string; version: AppVersion } | null = null;
  for (const tag of tags) {
    const version = versionOfTag(tag.trim());
    if (version === null) continue;
    if (newest === null || versionCodeOf(version) > versionCodeOf(newest.version)) {
      newest = { tag: tag.trim(), version };
    }
  }
  return newest?.tag ?? null;
}

function git(root: string, args: readonly string[]): string[] {
  const output = execFileSync("git", args, { cwd: root, encoding: "utf8" });
  return output.split("\n").filter((line) => line.trim() !== "");
}

/** The subjects of the app's commits since the last app release, or of all of them before one. */
export function readCommitSubjects(root: string): string[] {
  const tag = newestTag(git(root, ["tag", "--list", `${TAG_PREFIX}*`]));
  const range = tag === null ? "HEAD" : `${tag}..HEAD`;
  return git(root, ["log", "--format=%s", range, "--", ...APP_PATHS]);
}
