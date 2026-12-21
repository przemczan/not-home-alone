// Where an install's updates come from (docs/installation/git-mode.md): signed releases, or, on a
// test instance, the head of one branch of one repository. Only the root-owned config.env says
// which, as the installer wrote it; nothing the app writes changes it. Verify reads the file as
// root; the git-mode units, which can't read it, get its values from systemd's EnvironmentFile=.
import { readFile } from "node:fs/promises";

export const UPDATE_SOURCE_KEY = "NOTHOMEALONE_UPDATE_SOURCE";
export const UPDATE_REPOSITORY_KEY = "NOTHOMEALONE_UPDATE_REPOSITORY";
export const UPDATE_BRANCH_KEY = "NOTHOMEALONE_UPDATE_BRANCH";

export type UpdateSource =
  | { readonly kind: "release" }
  | { readonly kind: "git"; readonly repository: string; readonly branch: string };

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

export function isGitRepository(value: string): boolean {
  return REPOSITORY.test(value);
}

export function isBranchName(value: string): boolean {
  return BRANCH.test(value);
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
  return { kind: "git", repository, branch };
}

/** The update source config.env names, read as root; release when the file says nothing. */
export async function readUpdateSource(configFile: string): Promise<UpdateSource> {
  const values = parseEnvironmentFile(await readFile(configFile, "utf8"));
  return updateSourceOf((key) => values.get(key));
}
