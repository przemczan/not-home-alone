// `main.js git-check`, run by nothomealone-update-git-check.service as the build user
// (docs/installation/git-mode.md): lists the remote's branches, fetches the selected branch into a
// clone that is never checked out, and writes head.json with the branch's latest commit, the
// version a build of it has and the branches that may be chosen. When the selected branch is gone
// from the remote (merged), it selects main and says so in head.json.
//
// The app starts the unit but gives it nothing: the repository and the branches that may be chosen
// come from the root-owned config.env, by systemd's EnvironmentFile=, and the branch from the build
// user's own selected-branch. Git runs with hooks off and no submodules, and nothing of the
// repository runs here: its version is read from git's own output.
import { execFile } from "node:child_process";
import { mkdir, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { isMissing, writeDurably } from "../durable-file.ts";
import { RELEASE_BRANCH_FILE, type HelperPaths } from "../paths.ts";
import {
  isAllowedBranch,
  isBranchName,
  MAIN_BRANCH,
  updateSourceOf,
  UpdateSourceError,
} from "../update-source.ts";
import {
  formatHead,
  isCommit,
  MAX_BRANCHES,
  parseHead,
  RECORD_MODE,
  type Head,
  type ReturnedToMain,
} from "./records.ts";
import { readSelectedBranch, writeSelectedBranch } from "./selected-branch.ts";
import { readDevVersion } from "./version.ts";

export { RECORD_MODE };

/** Runs git with `args` and answers its stdout; throws, with git's own message, when it fails. */
export type Git = (args: readonly string[]) => Promise<string>;

/** A fetch of a large repository over a slow line ends well within this; a hung one doesn't. */
const GIT_TIMEOUT_MS = 30 * 60 * 1000;
/** head.json's failure holds at most this much of git's message. */
export const MAX_FAILURE = 2000;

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

/** What config.env says of git mode: where to fetch from and which branches may be chosen. */
export interface GitMode {
  readonly repository: string;
  /** The branch the install started on, until selected-branch is written. */
  readonly configuredBranch: string;
  readonly allowedBranches: string;
}

export async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

/**
 * The repository and the branches config.env allows, or null, said in the log, when this instance
 * takes no git build: not in git mode, or updates from Settings switched off, which the helper
 * checks again as verify does, whatever the app says.
 */
export async function gitModeOf(dependencies: GitModeDependencies): Promise<GitMode | null> {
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
  if (await exists(paths.switchMarker)) {
    log("Refusing: updates from Settings are off.");
    return null;
  }
  return {
    repository: source.repository,
    configuredBranch: source.branch,
    allowedBranches: source.allowedBranches,
  };
}

/**
 * The branch selected-branch names, written from config.env's first when it is missing (an
 * install from before branches could be switched); null, said in the log, for one that may not be
 * built. It goes on git's command line, so it is checked here, whatever wrote it.
 */
export async function selectedBranchOf(
  dependencies: GitModeDependencies,
  mode: GitMode,
): Promise<string | null> {
  const { log, paths } = dependencies;
  let branch: string | null;
  try {
    branch = await readSelectedBranch(paths);
  } catch (error) {
    log(`Refusing: ${error instanceof Error ? error.message : String(error)}.`);
    return null;
  }
  if (branch === null) {
    branch = mode.configuredBranch;
    if (!isBranchName(branch)) {
      log("Refusing: the configured branch is not a branch name.");
      return null;
    }
    await writeSelectedBranch(paths, branch);
    log(`Selected ${branch}, the branch config.env starts on.`);
  }
  if (!isAllowedBranch(mode.allowedBranches, branch)) {
    log(`Refusing: ${branch} is not main and doesn't match NOTHOMEALONE_UPDATE_BRANCHES.`);
    return null;
  }
  return branch;
}

/** The ref the clone keeps the branch's head in. */
export function remoteRefOf(branch: string): string {
  return `refs/remotes/origin/${branch}`;
}

/** The refspec each fetch of `branch` names, so only that branch is fetched. */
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
 * Makes sure the clone is of the configured repository, cloning it again when it is missing,
 * broken, or of another repository (config.env changed): never checked out, no submodules, and
 * only `branch`; each fetch names the one branch it takes.
 */
export async function ensureClone(
  dependencies: GitModeDependencies,
  repository: string,
  branch: string,
): Promise<void> {
  const { git, log, paths } = dependencies;
  const clone = paths.buildRepository;
  if (await exists(clone)) {
    if ((await cloneConfig(git, clone, "remote.origin.url")) === repository) return;
    log("The clone is not of the configured repository: cloning again.");
    await rm(clone, { recursive: true, force: true });
  }
  await mkdir(paths.buildFolder, { recursive: true });
  log(`Cloning ${branch} of ${repository}.`);
  await git([
    "clone",
    "--no-checkout",
    "--single-branch",
    "--no-recurse-submodules",
    `--branch=${branch}`,
    "--",
    repository,
    clone,
  ]);
}

/** Fetches only `branch` into the clone and answers its head, a full sha. */
export async function fetchBranch(
  dependencies: GitModeDependencies,
  repository: string,
  branch: string,
): Promise<string> {
  const { git } = dependencies;
  const clone = dependencies.paths.buildRepository;
  await ensureClone(dependencies, repository, branch);
  // Tags that point into the branch follow by themselves; the version rule needs them.
  await git([
    "-C",
    clone,
    "fetch",
    "--no-recurse-submodules",
    "--prune",
    "--",
    "origin",
    refspecOf(branch),
  ]);
  const head = (
    await git([
      "-C",
      clone,
      "rev-parse",
      "--verify",
      "--end-of-options",
      `${remoteRefOf(branch)}^{commit}`,
    ])
  ).trim();
  // The guard narrows its own variable to never when it fails, so the message shows `head`.
  const commit = head;
  if (!isCommit(commit)) throw new Error(`The branch's head is not a full sha: ${head}`);
  return commit;
}

/** The names of the remote's branches, as `git ls-remote --heads` lists them. */
async function remoteBranches(
  dependencies: GitModeDependencies,
  repository: string,
): Promise<string[]> {
  const listed = await dependencies.git(["ls-remote", "--heads", "--", repository]);
  const branches: string[] = [];
  for (const line of listed.split("\n")) {
    const match = /^[0-9a-f]{40}\trefs\/heads\/(.+)$/.exec(line.trim());
    if (match?.[1] !== undefined) branches.push(match[1]);
  }
  return branches;
}

/** The branch the running release was built from; null for a release, which has none. */
async function runningBranch(paths: HelperPaths): Promise<string | null> {
  try {
    return (await readFile(join(paths.currentRelease, RELEASE_BRANCH_FILE), "utf8")).trim();
  } catch {
    return null;
  }
}

/** The last head.json; null when there is none or it can't be read, as the check writes anew. */
async function previousHead(paths: HelperPaths): Promise<Head | null> {
  try {
    return parseHead(await readFile(paths.headFile, "utf8"));
  } catch {
    return null;
  }
}

export interface GitCheckOptions {
  /** The switch unit chose the branch just now: a back-on-main notice no longer applies. */
  readonly chosen?: boolean;
}

interface Found {
  readonly branch: string;
  readonly branches: readonly string[];
  readonly returnedToMain: ReturnedToMain | null;
}

/**
 * Lists the remote's branches and goes back to main when the selected one is gone. A remote that
 * lists no main is taken as an answer gone wrong, never as every branch deleted.
 */
async function findBranch(
  dependencies: GitModeDependencies,
  mode: GitMode,
  selected: string,
  returnedToMain: ReturnedToMain | null,
): Promise<Found> {
  const { log, now, paths } = dependencies;
  const remote = await remoteBranches(dependencies, mode.repository);
  if (!remote.includes(MAIN_BRANCH)) throw new Error("The remote lists no main branch");
  const branches = remote.filter((name) => isAllowedBranch(mode.allowedBranches, name)).toSorted();
  // head.json lists at most so many; a repository with more lists the first.
  if (branches.length > MAX_BRANCHES) branches.length = MAX_BRANCHES;
  if (!remote.includes(selected)) {
    log(`${selected} is gone from the remote, likely merged: going back to main.`);
    await writeSelectedBranch(paths, MAIN_BRANCH);
    return {
      branch: MAIN_BRANCH,
      branches,
      returnedToMain: { branch: selected, at: now().toISOString() },
    };
  }
  // The notice stays until an install of the selected branch runs.
  const installed = returnedToMain !== null && (await runningBranch(paths)) === selected;
  return { branch: selected, branches, returnedToMain: installed ? null : returnedToMain };
}

/** Lists the branches, fetches the selected one and writes head.json; answers the exit code. */
export async function gitCheck(
  dependencies: GitModeDependencies,
  options: GitCheckOptions = {},
): Promise<number> {
  const { git, log, now, paths } = dependencies;
  const mode = await gitModeOf(dependencies);
  if (mode === null) return 1;
  const selected = await selectedBranchOf(dependencies, mode);
  if (selected === null) return 1;
  const previous = await previousHead(paths);
  let found: Found = {
    branch: selected,
    branches: previous?.branches ?? [],
    returnedToMain: options.chosen === true ? null : (previous?.returnedToMain ?? null),
  };
  let head: Head;
  let exitCode: number;
  try {
    found = await findBranch(dependencies, mode, selected, found.returnedToMain);
    const commit = await fetchBranch(dependencies, mode.repository, found.branch);
    const version = await readDevVersion(paths.buildRepository, commit, (repository, args) =>
      git(["-C", repository, ...args]),
    );
    head = { commit, version, checkedAt: now().toISOString(), failure: null, ...found };
    exitCode = 0;
    log(`${found.branch} is at ${commit}, which builds as ${version}.`);
  } catch (error) {
    const failure = (error instanceof Error ? error.message : String(error)).slice(0, MAX_FAILURE);
    head = { commit: null, version: null, checkedAt: now().toISOString(), failure, ...found };
    exitCode = 1;
    log(`The git check failed: ${failure}`);
  }
  await writeDurably(paths.headFile, formatHead(head), RECORD_MODE);
  return exitCode;
}
