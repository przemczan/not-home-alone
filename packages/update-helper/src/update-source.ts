// Where an install's updates come from (docs/installation/git-mode.md): signed releases, or, on a
// test instance, the head of one branch of one repository. Only the root-owned config.env says
// which, as the installer wrote it; nothing the app writes changes it. Verify reads the file as
// root; the git-mode units, which can't read it, get its values from systemd's EnvironmentFile=.
import { readFile } from "node:fs/promises";

export const UPDATE_SOURCE_KEY = "NOTHOMEALONE_UPDATE_SOURCE";
export const UPDATE_REPOSITORY_KEY = "NOTHOMEALONE_UPDATE_REPOSITORY";
/** The branch a git-mode install starts on; the build user's selected-branch holds the current one. */
export const UPDATE_BRANCH_KEY = "NOTHOMEALONE_UPDATE_BRANCH";
/** A glob of the branches the instance may switch to, `*` when unset; main is always allowed. */
export const UPDATE_BRANCHES_KEY = "NOTHOMEALONE_UPDATE_BRANCHES";
/** The branch every repository is taken to have, and a git-mode instance goes back to. */
export const MAIN_BRANCH = "main";

export type UpdateSource =
  | { readonly kind: "release" }
  | {
      readonly kind: "git";
      readonly repository: string;
      /** The branch the install started on, until the build user's selected-branch is written. */
      readonly branch: string;
      /** The glob of the branches that may be chosen, besides main. */
      readonly allowedBranches: string;
    };

export class UpdateSourceError extends Error {
  override readonly name = "UpdateSourceError";
}

/** `https://…`, `ssh://…` or scp-like `git@host:owner/repo(.git)`; no spaces, quotes or `-` first. */
const REPOSITORY =
  /^(?:(?:https|ssh):\/\/[A-Za-z0-9._~%@:-]+(?:\/[A-Za-z0-9._~%+-]+)+|git@[A-Za-z0-9.-]+:[A-Za-z0-9._~-]+(?:\/[A-Za-z0-9._~-]+)*)\/?$/;
/**
 * A branch name with git's safe characters, no `..` and no `-` or `/` first, at most 255
 * characters: the BRANCH rule of scripts/release/arguments.ts and the server's release-root.ts.
 */
const BRANCH = /^(?!.*\.\.)(?!.*\/\/)(?!.*\/$)(?!.*\.lock$)[A-Za-z0-9._][A-Za-z0-9._/-]{0,254}$/;
/** A branch name's characters, with `*` for any run of them and `?` for one. */
const BRANCH_GLOB = /^[A-Za-z0-9._/*?-]{1,255}$/;

export function isGitRepository(value: string): boolean {
  return REPOSITORY.test(value);
}

export function isBranchName(value: string): boolean {
  return BRANCH.test(value);
}

export function isBranchGlob(value: string): boolean {
  return BRANCH_GLOB.test(value);
}

/** Whether `branch` matches the glob, `*` across `/` too, as a shell's `case` matches. */
export function matchesBranchGlob(glob: string, branch: string): boolean {
  const pattern = glob
    .split("")
    .map((character) =>
      character === "*" ? ".*" : character === "?" ? "." : character.replace(/[.]/g, "\\."),
    )
    .join("");
  return new RegExp(`^${pattern}$`).test(branch);
}

/** Whether a git-mode instance may be on `branch`: a branch name, main or matching the glob. */
export function isAllowedBranch(allowedBranches: string, branch: string): boolean {
  return (
    isBranchName(branch) && (branch === MAIN_BRANCH || matchesBranchGlob(allowedBranches, branch))
  );
}

/**
 * The KEY=value lines of an environment file as systemd reads them for these keys: comments and
 * blank lines skipped, one pair of matching quotes taken off. A later line wins.
 */
export function parseEnvironmentFile(text: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const line of text.split("\n")) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
    if (match === null) continue;
    const [, key = "", raw = ""] = match;
    const value = raw.trim();
    const quoted = /^(["'])(.*)\1$/.exec(value);
    values.set(key, quoted?.[2] ?? value);
  }
  return values;
}

/** The update source the values name; throws an {@link UpdateSourceError} for one out of form. */
export function updateSourceOf(values: (key: string) => string | undefined): UpdateSource {
  const source = values(UPDATE_SOURCE_KEY) ?? "";
  if (source === "" || source === "release") return { kind: "release" };
  if (source !== "git") {
    throw new UpdateSourceError(`${UPDATE_SOURCE_KEY} is "${source}", not release or git`);
  }
  const repository = values(UPDATE_REPOSITORY_KEY) ?? "";
  const branch = values(UPDATE_BRANCH_KEY) ?? "";
  if (!isGitRepository(repository)) {
    throw new UpdateSourceError(`${UPDATE_REPOSITORY_KEY} names no https, ssh or git@ repository`);
  }
  if (!isBranchName(branch)) {
    throw new UpdateSourceError(`${UPDATE_BRANCH_KEY} names no branch`);
  }
  const allowedBranches = values(UPDATE_BRANCHES_KEY) ?? "";
  if (allowedBranches !== "" && !isBranchGlob(allowedBranches)) {
    throw new UpdateSourceError(`${UPDATE_BRANCHES_KEY} is not a glob of branch names`);
  }
  return { kind: "git", repository, branch, allowedBranches: allowedBranches || "*" };
}

/** The update source config.env names, read as root; release when the file says nothing. */
export async function readUpdateSource(configFile: string): Promise<UpdateSource> {
  const values = parseEnvironmentFile(await readFile(configFile, "utf8"));
  return updateSourceOf((key) => values.get(key));
}
