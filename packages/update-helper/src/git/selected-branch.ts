// The build user's selected-branch (docs/installation/git-mode.md#switching-branches): the branch a
// git-mode instance is on. Only the build user's units write it: the installer's first copy, the
// git check going back to main, and the switch unit choosing a branch. The check and the build
// read it here; verify reads it as root by the pinned-read rules.
import { readFile } from "node:fs/promises";
import { isMissing, writeDurably } from "../durable-file.ts";
import type { HelperPaths } from "../paths.ts";
import { isBranchName } from "../update-source.ts";
import { RECORD_MODE } from "./records.ts";

/** One branch name and a newline: anything more is not a selected-branch. */
export const MAX_SELECTED_BRANCH_BYTES = 512;

export function formatSelectedBranch(branch: string): string {
  return `${branch}\n`;
}

/** The branch the file names, or null for a file out of form. */
export function parseSelectedBranch(text: string): string | null {
  const branch = text.endsWith("\n") ? text.slice(0, -1) : text;
  return isBranchName(branch) ? branch : null;
}

/** The selected branch; null when the file is missing. Throws for one out of form. */
export async function readSelectedBranch(paths: HelperPaths): Promise<string | null> {
  let text: string;
  try {
    text = await readFile(paths.selectedBranchFile, "utf8");
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
  const branch = parseSelectedBranch(text);
  if (branch === null) throw new Error(`${paths.selectedBranchFile} names no branch`);
  return branch;
}

/** Readable by the service user's group, as head.json is, so the app and verify read it. */
export async function writeSelectedBranch(paths: HelperPaths, branch: string): Promise<void> {
  await writeDurably(paths.selectedBranchFile, formatSelectedBranch(branch), RECORD_MODE);
}
