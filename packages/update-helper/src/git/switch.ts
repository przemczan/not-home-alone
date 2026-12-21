// `main.js switch`, run by nothomealone-update-switch.service as the build user
// (docs/installation/git-mode.md#switching-branches): does the step the app's switch request asks.
// `look` fetches only the branch named and reads its migration journal from git's object store,
// so the app can tell whether that branch knows every migration the database ran. `choose` then
// selects the branch, only if it is the one looked at and its head hasn't moved since, and runs
// the git check so head.json follows it.
//
// The request is the app's, so nothing in it is trusted: it is read by the pinned-read rules, holds
// exactly its keys, and names a branch only by the safe-ref rule and the NOTHOMEALONE_UPDATE_BRANCHES
// glob of the root-owned config.env, or main. Git takes the name only after `--` or inside a full
// ref, with hooks off and no submodules, and nothing of the repository runs.
import { readFile } from "node:fs/promises";
import { isMissing, writeDurably } from "../durable-file.ts";
import { PinnedFolder, type Owner } from "../pinned-file.ts";
import { isAllowedBranch, isBranchName } from "../update-source.ts";
import {
  fetchBranch,
  gitCheck,
  gitModeOf,
  MAX_FAILURE,
  type GitMode,
  type GitModeDependencies,
} from "./check.ts";
import {
  formatBranchSwitch,
  isMigrationTag,
  MAX_MIGRATION_TAGS,
  MAX_RECORD_BYTES,
  parseBranchSwitch,
  parseSwitchRequest,
  RECORD_MODE,
  type BranchSwitch,
  type SwitchRequest,
} from "./records.ts";
import { writeSelectedBranch } from "./selected-branch.ts";

/** Where every commit of the repository keeps the server's migration journal. */
export const JOURNAL_PATH = "apps/server/drizzle/meta/_journal.json";

export interface SwitchDependencies extends GitModeDependencies {
  /** The service user, whose folder and file the request must be. */
  readonly serviceUser: () => Promise<Owner>;
}

/** A refusal said in switch.json, for the app to show. */
class SwitchRefusal extends Error {
  override readonly name = "SwitchRefusal";
}

/** Reads the app's switch request by the pinned-read rules. */
async function readSwitchRequest(dependencies: SwitchDependencies): Promise<SwitchRequest> {
  const { paths } = dependencies;
  const folder = await PinnedFolder.open(
    paths.branchSwitchRequestMount,
    await dependencies.serviceUser(),
    // The build user reads it through its own group, which the service user gives the folder.
    { groupReadable: true },
  );
  try {
    const file = await folder.openFile(paths.branchSwitchRequestFileName, MAX_RECORD_BYTES);
    try {
      return parseSwitchRequest((await file.read()).toString("utf8"));
    } finally {
      await file.close();
    }
  } finally {
    await folder.close();
  }
}

/** The tags of a drizzle-kit journal, in the order they apply, checked as switch.json holds them. */
export function journalTags(text: string): string[] {
  const journal: unknown = JSON.parse(text);
  const entries =
    typeof journal === "object" && journal !== null && "entries" in journal
      ? journal.entries
      : undefined;
  if (!Array.isArray(entries) || entries.length > MAX_MIGRATION_TAGS) {
    throw new SwitchRefusal("The branch's migration journal lists no entries");
  }
  const tagged = entries.map((entry: unknown) => {
    const idx = typeof entry === "object" && entry !== null && "idx" in entry ? entry.idx : null;
    const tag = typeof entry === "object" && entry !== null && "tag" in entry ? entry.tag : null;
    if (typeof idx !== "number" || !isMigrationTag(tag)) {
      throw new SwitchRefusal("The branch's migration journal has an entry out of form");
    }
    return { idx, tag };
  });
  return tagged.toSorted((a, b) => a.idx - b.idx).map((entry) => entry.tag);
}

async function writeRecord(
  dependencies: SwitchDependencies,
  record: Omit<BranchSwitch, "at">,
): Promise<void> {
  await writeDurably(
    dependencies.paths.branchSwitchFile,
    formatBranchSwitch({ ...record, at: dependencies.now().toISOString() }),
    RECORD_MODE,
  );
}

/** Fetches the branch and writes its head and migration tags to switch.json. */
async function look(dependencies: SwitchDependencies, mode: GitMode, branch: string) {
  const commit = await fetchBranch(dependencies, mode.repository, branch);
  // The commit is a full sha, so `<sha>:<path>` can't be read as an option.
  const journal = await dependencies.git([
    "-C",
    dependencies.paths.buildRepository,
    "show",
    `${commit}:${JOURNAL_PATH}`,
  ]);
  const migrationTags = journalTags(journal);
  await writeRecord(dependencies, { step: "look", branch, commit, migrationTags, failure: null });
  dependencies.log(`${branch} is at ${commit}, with ${migrationTags.length} migrations.`);
  return 0;
}

/** The last `look`, which a `choose` must follow; null when there is none. */
async function lastLook(dependencies: SwitchDependencies): Promise<BranchSwitch | null> {
  try {
    const record = parseBranchSwitch(await readFile(dependencies.paths.branchSwitchFile, "utf8"));
    return record.step === "look" && record.failure === null ? record : null;
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

/** Selects the branch looked at, if its head is still the commit looked at, and checks it. */
async function choose(
  dependencies: SwitchDependencies,
  mode: GitMode,
  branch: string,
  commit: string,
): Promise<number> {
  const looked = await lastLook(dependencies);
  if (looked?.branch !== branch || looked.commit !== commit) {
    throw new SwitchRefusal(`${branch} at ${commit} is not the branch looked at last`);
  }
  const head = await fetchBranch(dependencies, mode.repository, branch);
  if (head !== commit) {
    throw new SwitchRefusal(`${branch} moved to ${head} since it was looked at; look again`);
  }
  await writeSelectedBranch(dependencies.paths, branch);
  await writeRecord(dependencies, { ...looked, step: "choose" });
  dependencies.log(`Selected ${branch}.`);
  return gitCheck(dependencies, { chosen: true });
}

/** Does the step the switch request asks; answers the exit code. */
export async function branchSwitch(dependencies: SwitchDependencies): Promise<number> {
  const { log } = dependencies;
  const mode = await gitModeOf(dependencies);
  if (mode === null) return 1;
  let request: SwitchRequest;
  try {
    request = await readSwitchRequest(dependencies);
  } catch (error) {
    log(`Refusing the switch request: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
  const { branch, step } = request;
  // Only a branch name is written to switch.json; the app checks names before it asks.
  if (!isBranchName(branch)) {
    log("Refusing: the switch request names no branch.");
    return 1;
  }
  try {
    if (!isAllowedBranch(mode.allowedBranches, branch)) {
      throw new SwitchRefusal(
        `${branch} is not main and doesn't match NOTHOMEALONE_UPDATE_BRANCHES (${mode.allowedBranches})`,
      );
    }
    if (request.commit === undefined) return await look(dependencies, mode, branch);
    return await choose(dependencies, mode, branch, request.commit);
  } catch (error) {
    const failure = (error instanceof Error ? error.message : String(error)).slice(0, MAX_FAILURE);
    log(`Refusing to ${step} ${branch}: ${failure}`);
    await writeRecord(dependencies, {
      step,
      branch,
      commit: request.commit ?? null,
      migrationTags: [],
      failure,
    });
    return 1;
  }
}
