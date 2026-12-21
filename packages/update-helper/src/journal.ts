// The helper's journal and staged.json (docs/installation/updates-and-backups.md#the-helper-service).
// The journal is written, durably, before each phase starts, so `update-recover` knows after a cut
// how far an update got and what it changed; it is removed once the update ended either way.
// staged.json records what verify checked, for apply to hold the journal against.
import { readFile } from "node:fs/promises";
import type { HelperPaths } from "./paths.ts";
import { isRequestId, isRunVersion, PROTOCOL_FORMAT } from "./protocol.ts";
import { isMissing, removeDurably, writeDurably } from "./durable-file.ts";

export const journalPhases = [
  "verified",
  "backing-up",
  "installing",
  "restarting",
  "rolling-back",
] as const;
export type JournalPhase = (typeof journalPhases)[number];

function isPhase(value: unknown): value is JournalPhase {
  return journalPhases.some((phase) => phase === value);
}

export interface Journal {
  readonly format: typeof PROTOCOL_FORMAT;
  readonly phase: JournalPhase;
  readonly requestId: string;
  readonly fromVersion: string;
  readonly toVersion: string;
  /** The verified release, unpacked in work/: the folder its installer runs from. */
  readonly release: string;
  /** The pre-update snapshot's path, once taken. */
  readonly snapshot: string | null;
  /** Set before the new release first starts: from then on a rollback restores the snapshot. */
  readonly dataTouched: boolean;
}

export interface Staged {
  readonly format: typeof PROTOCOL_FORMAT;
  readonly requestId: string;
  readonly fromVersion: string;
  readonly toVersion: string;
  readonly architecture: string;
  readonly tarball: string;
  readonly tarballSha256: string;
  /** The ids of the pinned keys SHA256SUMS was checked with; none for a git-mode build. */
  readonly keyIds: readonly string[];
  readonly release: string;
  readonly verifiedAt: string;
}

export class JournalError extends Error {
  override readonly name = "JournalError";
}

const JOURNAL_KEYS = [
  "format",
  "phase",
  "requestId",
  "fromVersion",
  "toVersion",
  "release",
  "snapshot",
  "dataTouched",
] as const;

const STAGED_KEYS = [
  "format",
  "requestId",
  "fromVersion",
  "toVersion",
  "architecture",
  "tarball",
  "tarballSha256",
  "keyIds",
  "release",
  "verifiedAt",
] as const;

function inOrder<T extends object>(value: T, keys: readonly (keyof T)[]): string {
  return `${JSON.stringify(Object.fromEntries(keys.map((key) => [key, value[key]])), null, 2)}\n`;
}

export async function writeJournal(paths: HelperPaths, journal: Journal): Promise<void> {
  await writeDurably(paths.journalFile, inOrder(journal, JOURNAL_KEYS), 0o600);
}

/** Marks the update ended: nothing is left to recover. */
export async function clearJournal(paths: HelperPaths): Promise<void> {
  await removeDurably(paths.journalFile);
}

/** The unfinished update's journal; null when none is. Throws JournalError when it can't be read. */
export async function readJournal(paths: HelperPaths): Promise<Journal | null> {
  let text: string;
  try {
    text = await readFile(paths.journalFile, "utf8");
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
  const fields = fieldsOf(text, JOURNAL_KEYS, paths.journalFile);
  const phase = fields.get("phase");
  const requestId = fields.get("requestId");
  const fromVersion = fields.get("fromVersion");
  const toVersion = fields.get("toVersion");
  const release = fields.get("release");
  const snapshot = fields.get("snapshot");
  const dataTouched = fields.get("dataTouched");
  if (
    fields.get("format") !== PROTOCOL_FORMAT ||
    !isPhase(phase) ||
    !isRequestId(requestId) ||
    // A git-mode test instance updates from and to development builds, X.Y.Z-dev+<sha7>.
    !isRunVersion(fromVersion) ||
    !isRunVersion(toVersion) ||
    typeof release !== "string" ||
    !(snapshot === null || typeof snapshot === "string") ||
    typeof dataTouched !== "boolean"
  ) {
    throw new JournalError(`${paths.journalFile} is out of form`);
  }
  return {
    format: PROTOCOL_FORMAT,
    phase,
    requestId,
    fromVersion,
    toVersion,
    release,
    snapshot,
    dataTouched,
  };
}

export async function writeStaged(paths: HelperPaths, staged: Staged): Promise<void> {
  await writeDurably(paths.stagedFile, inOrder(staged, STAGED_KEYS), 0o600);
}

export async function clearStaged(paths: HelperPaths): Promise<void> {
  await removeDurably(paths.stagedFile);
}

/** staged.json; throws JournalError when it is missing or out of form. */
export async function readStaged(paths: HelperPaths): Promise<Staged> {
  let text: string;
  try {
    text = await readFile(paths.stagedFile, "utf8");
  } catch (error) {
    if (isMissing(error)) throw new JournalError(`There is no ${paths.stagedFile}`);
    throw error;
  }
  const fields = fieldsOf(text, STAGED_KEYS, paths.stagedFile);
  const textField = (key: (typeof STAGED_KEYS)[number]): string => {
    const value = fields.get(key);
    if (typeof value !== "string")
      throw new JournalError(`${paths.stagedFile}'s ${key} is not text`);
    return value;
  };
  const keyIds = fields.get("keyIds");
  if (
    fields.get("format") !== PROTOCOL_FORMAT ||
    !Array.isArray(keyIds) ||
    !keyIds.every((id) => typeof id === "string")
  ) {
    throw new JournalError(`${paths.stagedFile} is out of form`);
  }
  return {
    format: PROTOCOL_FORMAT,
    requestId: textField("requestId"),
    fromVersion: textField("fromVersion"),
    toVersion: textField("toVersion"),
    architecture: textField("architecture"),
    tarball: textField("tarball"),
    tarballSha256: textField("tarballSha256"),
    keyIds: keyIds.map(String),
    release: textField("release"),
    verifiedAt: textField("verifiedAt"),
  };
}

function fieldsOf(text: string, keys: readonly string[], file: string): Map<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new JournalError(`${file} is not JSON`);
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new JournalError(`${file} is not an object`);
  }
  const fields = new Map(Object.entries(value));
  if (fields.size !== keys.length || !keys.every((key) => fields.has(key))) {
    throw new JournalError(`${file} must hold exactly ${keys.join(", ")}`);
  }
  return fields;
}
