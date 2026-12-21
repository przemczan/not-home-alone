// `main.js git-check`, run by nothomealone-update-git-check.service as the build user
// (docs/installation/git-mode.md): fetches the configured branch into a clone that is never checked
// out, and writes head.json with the branch's latest commit and the version a build of it has.
//
// The app starts the unit but gives it nothing: the repository and the branch come from the
// root-owned config.env, by systemd's EnvironmentFile=. So a compromised app can at most have the
// head of the configured branch fetched. Git runs with hooks off and no submodules, and nothing of
// the repository runs here: its version is read from git's own output.
import { execFile } from "node:child_process";
import { mkdir, rm, stat } from "node:fs/promises";
import { isMissing, writeDurably } from "../durable-file.ts";
import type { HelperPaths } from "../paths.ts";
import { isBranchName, updateSourceOf, UpdateSourceError } from "../update-source.ts";
import { formatHead, isCommit, type Head } from "./records.ts";
import { readDevVersion } from "./version.ts";

/** Runs git with `args` and answers its stdout; throws, with git's own message, when it fails. */
export type Git = (args: readonly string[]) => Promise<string>;

/** A fetch of a large repository over a slow line ends well within this; a hung one doesn't. */
const GIT_TIMEOUT_MS = 30 * 60 * 1000;
/** head.json's failure holds at most this much of git's message. */
const MAX_FAILURE = 2000;
/** head.json and the build's files: the build user's, readable by the service user's group. */
export const RECORD_MODE = 0o640;

/**
 * The real git: hooks off, whatever the repository's or the user's config says (a `-c` beats
 * both), and nothing interactive, so a repository that wants a password or an unknown host key
 * fails at once rather than hanging the unit.
 */
export const systemGit: Git = (args) =>
  new Promise((resolve, reject) => {
    execFile(
      "git",
      ["-c", "core.hooksPath=/dev/null", ...args],
      {
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
        timeout: GIT_TIMEOUT_MS,
        env: {
          ...process.env,
          GIT_TERMINAL_PROMPT: "0",
          GIT_SSH_COMMAND: "ssh -o BatchMode=yes",
        },
      },
      (error, stdout, stderr) => {
        if (error === null) resolve(stdout);
        else reject(new Error(`git ${args.join(" ")} failed: ${stderr.trim() || error.message}`));
      },
    );
  });

export interface GitModeDependencies {
  readonly paths: HelperPaths;
  /** The unit's environment, where systemd put config.env's values. */
  readonly env: (key: string) => string | undefined;
  readonly now: () => Date;
  readonly git: Git;
  readonly log: (line: string) => void;
}

export interface GitSource {
  readonly repository: string;
  readonly branch: string;
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

/**
 * The configured repository and branch, or null, said in the log, when this instance takes no git
 * build: not in git mode, or updates from Settings switched off, which the helper checks again as
 * verify does, whatever the app says.
 */
export async function gitSourceOf(dependencies: GitModeDependencies): Promise<GitSource | null> {
  const { env, log, paths } = dependencies;
  let source;
  try {
    source = updateSourceOf(env);
  } catch (error) {
    if (!(error instanceof UpdateSourceError)) throw error;
    log(`Refusing: config.env is not valid: ${error.message}.`);
    return null;
  }
  if (source.kind !== "git") {
    log("Refusing: this instance takes signed releases, not git builds.");
    return null;
  }
  // updateSourceOf checked it already; checked again here, as it goes on git's command line.
  if (!isBranchName(source.branch)) {
    log("Refusing: the configured branch is not a branch name.");
    return null;
  }
  if (await exists(paths.switchMarker)) {
    log("Refusing: updates from Settings are off.");
    return null;
  }
  return { repository: source.repository, branch: source.branch };
}

/** The ref the clone keeps the branch's head in. */
export function remoteRefOf(branch: string): string {
  return `refs/remotes/origin/${branch}`;
}

/** The fetch refspec a single-branch clone of `branch` has, and the one each check fetches. */
function refspecOf(branch: string): string {
  return `+refs/heads/${branch}:${remoteRefOf(branch)}`;
}

/** The clone's own config value, or null when it has none or isn't a repository. */
async function cloneConfig(git: Git, repository: string, key: string): Promise<string | null> {
  try {
    return (await git(["-C", repository, "config", "--get", key])).trim();
  } catch {
    return null;
  }
}

/**
 * Makes sure the clone is of the configured repository and branch, cloning it again when it is
 * missing, broken, or of another repository or branch (config.env changed): never checked out, no
 * submodules, only the branch.
 */
async function ensureClone(dependencies: GitModeDependencies, source: GitSource): Promise<void> {
  const { git, log, paths } = dependencies;
  const clone = paths.buildRepository;
  if (await exists(clone)) {
    const url = await cloneConfig(git, clone, "remote.origin.url");
    const refspec = await cloneConfig(git, clone, "remote.origin.fetch");
    if (url === source.repository && refspec === refspecOf(source.branch)) return;
    log("The clone is not of the configured repository and branch: cloning again.");
    await rm(clone, { recursive: true, force: true });
  }
  await mkdir(paths.buildFolder, { recursive: true });
  log(`Cloning ${source.branch} of ${source.repository}.`);
  await git([
    "clone",
    "--no-checkout",
    "--single-branch",
    "--no-recurse-submodules",
    "--branch",
    source.branch,
    "--",
    source.repository,
    clone,
  ]);
}

/** The branch's head after a fetch, and the version a build of it has. */
async function fetchHead(
  dependencies: GitModeDependencies,
  source: GitSource,
): Promise<{ readonly commit: string; readonly version: string }> {
  const { git } = dependencies;
  const clone = dependencies.paths.buildRepository;
  await ensureClone(dependencies, source);
  // Tags that point into the branch follow by themselves; the version rule needs them.
  await git([
    "-C",
    clone,
    "fetch",
    "--no-recurse-submodules",
    "--prune",
    "origin",
    refspecOf(source.branch),
  ]);
  const head = (
    await git(["-C", clone, "rev-parse", "--verify", `${remoteRefOf(source.branch)}^{commit}`])
  ).trim();
  // The guard narrows its own variable to never when it fails, so the message shows `head`.
  const commit = head;
  if (!isCommit(commit)) throw new Error(`The branch's head is not a full sha: ${head}`);
  const version = await readDevVersion(clone, commit, (repository, args) =>
    git(["-C", repository, ...args]),
  );
  return { commit, version };
}

/** Fetches the configured branch and writes head.json; answers the exit code. */
export async function gitCheck(dependencies: GitModeDependencies): Promise<number> {
  const { log, now, paths } = dependencies;
  const source = await gitSourceOf(dependencies);
  if (source === null) return 1;
  let head: Head;
  let exitCode: number;
  try {
    const { commit, version } = await fetchHead(dependencies, source);
    head = {
      commit,
      branch: source.branch,
      version,
      checkedAt: now().toISOString(),
      failure: null,
    };
    exitCode = 0;
    log(`${source.branch} is at ${commit}, which builds as ${version}.`);
  } catch (error) {
    const failure = (error instanceof Error ? error.message : String(error)).slice(0, MAX_FAILURE);
    head = {
      commit: null,
      branch: source.branch,
      version: null,
      checkedAt: now().toISOString(),
      failure,
    };
    exitCode = 1;
    log(`The git check failed: ${failure}`);
  }
  await writeDurably(paths.headFile, formatHead(head), RECORD_MODE);
  return exitCode;
}
