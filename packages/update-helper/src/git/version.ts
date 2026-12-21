// A development build's version, `<next X.Y.Z>-dev+<sha7>` (docs/installation/git-mode.md): the
// version the web app's next release would have, as scripts/release/app-versions.ts works it out,
// with the commit's short sha after it. Both the git check and `app-versions.ts --dev` use this
// file, so a branch's build has one version wherever it is made.
//
// It reads only git's own output (tags and commit messages), never a file of the repository, so the
// git check runs no code of the branch it versions.
import { execFile } from "node:child_process";

export type ReleaseType = "major" | "minor" | "patch";

export interface ReleasedVersion {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

/** The web app's release tags: `v` and X.Y.Z, with no prerelease part. */
const WEB_TAG = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
/**
 * The web app is everything but the mobile app, its release tools and the docs
 * (scripts/release/app-versions.ts WEB_PATHS).
 */
export const WEB_PATHS: readonly string[] = [
  ".",
  ":(exclude)apps/mobile",
  ":(exclude)tools/mobile-release",
  ":(exclude)docs",
];
/** The web app's version before its first release, whatever its commits call for. */
const FIRST_VERSION: ReleasedVersion = { major: 1, minor: 0, patch: 0 };

// Conventional Commits as conventional-commits-parser reads them with the conventionalcommits
// preset, which commit-analyzer uses for a release: a header `type(scope)!: subject`, and a
// `BREAKING CHANGE` or `BREAKING-CHANGE` note on any line after it.
const HEADER = /^(\w*)(?:\((.*)\))?(!?): (.*)$/;
const BREAKING_NOTE = /^[\s|*]*(?:BREAKING CHANGE|BREAKING-CHANGE)[:\s]+/i;

export function formatReleasedVersion(version: ReleasedVersion): string {
  return `${String(version.major)}.${String(version.minor)}.${String(version.patch)}`;
}

/** The web app's last release among the tags, the highest `vX.Y.Z`; null before the first. */
export function lastWebRelease(
  tags: readonly string[],
): { readonly tag: string; readonly version: ReleasedVersion } | null {
  let last: { tag: string; version: ReleasedVersion } | null = null;
  for (const tag of tags) {
    const match = WEB_TAG.exec(tag);
    if (match === null) continue;
    const [major = 0, minor = 0, patch = 0] = match.slice(1).map(Number);
    const version = { major, minor, patch };
    if (last === null || compare(version, last.version) > 0) last = { tag, version };
  }
  return last;
}

function compare(a: ReleasedVersion, b: ReleasedVersion): number {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch;
}

/** What one commit message calls for: null when neither a feature nor a breaking change. */
function releaseTypeOfMessage(message: string): ReleaseType | null {
  const [header = "", ...rest] = message.trim().split("\n");
  const match = HEADER.exec(header.trim());
  if (match?.[3] === "!" || rest.some((line) => BREAKING_NOTE.test(line))) return "major";
  return match?.[1] === "feat" ? "minor" : null;
}

/** What the commits call for together: the highest of theirs, a patch when none calls for more. */
export function releaseTypeOf(messages: readonly string[]): ReleaseType {
  let type: ReleaseType = "patch";
  for (const message of messages) {
    const own = releaseTypeOfMessage(message);
    if (own === "major") return "major";
    if (own === "minor") type = "minor";
  }
  return type;
}

/**
 * The web app's next release: its last raised by what the commits since call for, or 1.0.0 before
 * its first, as app-versions.ts's web stream starts.
 */
export function nextWebVersion(
  last: ReleasedVersion | null,
  messages: readonly string[],
): ReleasedVersion {
  if (last === null) return FIRST_VERSION;
  const type = releaseTypeOf(messages);
  if (type === "major") return { major: last.major + 1, minor: 0, patch: 0 };
  if (type === "minor") return { major: last.major, minor: last.minor + 1, patch: 0 };
  return { ...last, patch: last.patch + 1 };
}

/** `<next X.Y.Z>-dev+<sha7>` of a full commit sha. */
export function devVersionOf(next: ReleasedVersion, commit: string): string {
  return `${formatReleasedVersion(next)}-dev+${commit.slice(0, 7)}`;
}

/** Runs git with `args` in `repository` and answers its stdout; throws when git fails. */
export type GitReader = (repository: string, args: readonly string[]) => Promise<string>;

/** The real reader: git with hooks off, so no file of the repository runs. */
export const readGit: GitReader = (repository, args) =>
  new Promise((resolve, reject) => {
    execFile(
      "git",
      ["-c", "core.hooksPath=/dev/null", "-C", repository, ...args],
      { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error === null) resolve(stdout);
        else reject(new Error(`git ${args.join(" ")} failed: ${stderr.trim() || error.message}`));
      },
    );
  });

const RECORD_END = "\x1e";

/**
 * The dev version of `commit` (a full sha, or a ref such as `refs/remotes/origin/<branch>`) in
 * `repository`, from its tags and the messages of the web app's commits since its last release met
 * `commit`. It reads no working tree, so a clone that was never checked out does.
 */
export async function readDevVersion(
  repository: string,
  commit: string,
  git: GitReader = readGit,
): Promise<string> {
  const sha = (await git(repository, ["rev-parse", "--verify", `${commit}^{commit}`])).trim();
  const tags = (await git(repository, ["tag", "--list"])).split("\n").map((tag) => tag.trim());
  const last = lastWebRelease(tags);
  if (last === null) return devVersionOf(nextWebVersion(null, []), sha);
  const base = (await git(repository, ["merge-base", last.tag, sha])).trim();
  const range = `${base}..${sha}`;
  const messages = (
    await git(repository, ["log", `--format=%B${RECORD_END}`, range, "--", ...WEB_PATHS])
  )
    .split(RECORD_END)
    .map((message) => message.trim())
    .filter((message) => message !== "");
  return devVersionOf(nextWebVersion(last.version, messages), sha);
}
