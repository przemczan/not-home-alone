// The files git mode's units write in the build user's state folder (docs/installation/git-mode.md):
// head.json by the git check, built.json and build-status.json by the build, switch.json by the
// switch unit. Verify, running as root, and the app read them back, so each is parsed strictly, as
// the request is. The app's switch request, which the switch unit reads, is parsed here too.
import { isBranchName } from "../update-source.ts";
import { isDevVersion, ProtocolError } from "../protocol.ts";

const COMMIT = /^[0-9a-f]{40}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
/** A tarball's file name, as build-tarball.ts names it. */
const TARBALL = /^nothomealone-[0-9A-Za-z.+-]{5,80}-linux-(?:x64|arm64)\.tar\.gz$/;

/** The records' mode: the build user's, readable by the service user's group. */
export const RECORD_MODE = 0o640;
export const MAX_RECORD_BYTES = 16 * 1024;
/** head.json lists the branches and switch.json the migration tags, so they may be larger. */
export const MAX_LIST_RECORD_BYTES = 256 * 1024;
/** The most branches head.json lists, and migration tags switch.json lists. */
export const MAX_BRANCHES = 1000;
export const MAX_MIGRATION_TAGS = 5000;
/** A drizzle-kit migration tag, such as 0001_accounts. */
const MIGRATION_TAG = /^[A-Za-z0-9_-]{1,128}$/;
/** The build log's tail a status holds, as the helper's own status detail. */
export const MAX_LOG_TAIL = 2000;
const MAX_FAILURE = 2000;
const MAX_WARNING = 500;
const MAX_WARNINGS = 10;

export function isCommit(value: unknown): value is string {
  return typeof value === "string" && COMMIT.test(value);
}

/** The selected branch was deleted on the remote, so the git check went back to main. */
export interface ReturnedToMain {
  /** The branch that was deleted. */
  readonly branch: string;
  readonly at: string;
}

/** What the git check found: the branch's latest commit, or why it found none. */
export interface Head {
  readonly commit: string | null;
  /** The selected branch. */
  readonly branch: string;
  /** `<next X.Y.Z>-dev+<sha7>`, null with no commit. */
  readonly version: string | null;
  readonly checkedAt: string;
  /** Why the check failed, null when it found the commit. */
  readonly failure: string | null;
  /** The remote's branches that may be chosen: main and those matching the glob, sorted. */
  readonly branches: readonly string[];
  /** Set from going back to main until an install of the selected branch runs. */
  readonly returnedToMain: ReturnedToMain | null;
}

export const switchSteps = ["look", "choose"] as const;
export type SwitchStep = (typeof switchSteps)[number];

/**
 * The app's switch request: `look` to have the switch unit fetch a branch and read its migration
 * journal, then `choose` with the commit it looked at to select the branch.
 */
export interface SwitchRequest {
  readonly branch: string;
  readonly step: SwitchStep;
  /** Only with `choose`: the commit `look` found, which the branch's head must still be. */
  readonly commit?: string;
}

/** What the switch unit did with the last switch request: switch.json. */
export interface BranchSwitch {
  readonly step: SwitchStep;
  readonly branch: string;
  /** The branch's head looked at or chosen, null when it was refused before. */
  readonly commit: string | null;
  /** The tags of that commit's migration journal, in its order; empty when refused. */
  readonly migrationTags: readonly string[];
  /** Why the switch unit refused, null when it did what was asked. */
  readonly failure: string | null;
  readonly at: string;
}

/** What the build made: exactly one tarball of head.json's commit. */
export interface Built {
  readonly commit: string;
  readonly branch: string;
  readonly version: string;
  /** The tarball's file name in the output folder. */
  readonly tarball: string;
  readonly sha256: string;
}

export const buildPhases = [
  "checking-out",
  "downloading-node",
  "installing",
  "building",
  "built",
  "failed",
] as const;
export type BuildPhase = (typeof buildPhases)[number];

export interface BuildStatus {
  readonly commit: string;
  readonly version: string;
  readonly phase: BuildPhase;
  /** The build log's last {@link MAX_LOG_TAIL} characters. */
  readonly logTail: string;
  /** Such as the ffmpeg recipe differing from the installed release's. */
  readonly warnings: readonly string[];
  readonly updatedAt: string;
}

/** head.json as Part A's git check wrote it, read until the next check writes it whole. */
const LEGACY_HEAD_KEYS = ["commit", "branch", "version", "checkedAt", "failure"] as const;
const HEAD_KEYS = [...LEGACY_HEAD_KEYS, "branches", "returnedToMain"] as const;
const RETURNED_TO_MAIN_KEYS = ["branch", "at"] as const;
const LOOK_REQUEST_KEYS = ["branch", "step"] as const;
const CHOOSE_REQUEST_KEYS = ["branch", "step", "commit"] as const;
const SWITCH_KEYS = ["step", "branch", "commit", "migrationTags", "failure", "at"] as const;
const BUILT_KEYS = ["commit", "branch", "version", "tarball", "sha256"] as const;
const STATUS_KEYS = ["commit", "version", "phase", "logTail", "warnings", "updatedAt"] as const;

function format(record: object, keys: readonly string[]): string {
  const entries = new Map(Object.entries(record));
  return `${JSON.stringify(Object.fromEntries(keys.map((key) => [key, entries.get(key)])), null, 2)}\n`;
}

function objectOf(text: string, name: string, maxBytes: number): Map<string, unknown> {
  if (Buffer.byteLength(text) > maxBytes) {
    throw new ProtocolError(`${name} is over ${maxBytes} bytes`);
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new ProtocolError(`${name} is not JSON`);
  }
  return entriesOf(value, name);
}

function entriesOf(value: unknown, name: string): Map<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ProtocolError(`${name} is not an object`);
  }
  return new Map(Object.entries(value));
}

function hasExactly(entries: Map<string, unknown>, keys: readonly string[]): boolean {
  return entries.size === keys.length && keys.every((key) => entries.has(key));
}

function exactly(entries: Map<string, unknown>, keys: readonly string[], name: string) {
  if (!hasExactly(entries, keys)) {
    throw new ProtocolError(`${name} must hold exactly ${keys.join(", ")}`);
  }
  return entries;
}

function fieldsOf(
  text: string,
  keys: readonly string[],
  name: string,
  maxBytes = MAX_RECORD_BYTES,
): Map<string, unknown> {
  return exactly(objectOf(text, name, maxBytes), keys, name);
}

function check<T>(value: unknown, test: (value: unknown) => value is T, message: string): T {
  if (!test(value)) throw new ProtocolError(message);
  return value;
}

const isString = (value: unknown): value is string => typeof value === "string";
const isBranch = (value: unknown): value is string => isString(value) && isBranchName(value);
const isTimestamp = (value: unknown): value is string => isString(value) && TIMESTAMP.test(value);
const isNullableCommit = (value: unknown): value is string | null =>
  value === null || isCommit(value);
const isNullableDevVersion = (value: unknown): value is string | null =>
  value === null || isDevVersion(value);
const isFailure = (value: unknown): value is string | null =>
  value === null || (isString(value) && value.length <= MAX_FAILURE);

const isBranches = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length <= MAX_BRANCHES && value.every(isBranch);
const isMigrationTags = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length <= MAX_MIGRATION_TAGS &&
  value.every((tag) => isString(tag) && MIGRATION_TAG.test(tag));
const isSwitchStep = (value: unknown): value is SwitchStep =>
  switchSteps.some((step) => step === value);

export function isMigrationTag(value: unknown): value is string {
  return isString(value) && MIGRATION_TAG.test(value);
}

const isPhase = (value: unknown): value is BuildPhase =>
  buildPhases.some((phase) => phase === value);
const isWarnings = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length <= MAX_WARNINGS &&
  value.every((line) => isString(line) && line.length <= MAX_WARNING);

export function formatHead(head: Head): string {
  return format(
    {
      ...head,
      returnedToMain:
        head.returnedToMain === null
          ? null
          : { branch: head.returnedToMain.branch, at: head.returnedToMain.at },
    },
    HEAD_KEYS,
  );
}

function parseReturnedToMain(value: unknown): ReturnedToMain | null {
  if (value === null) return null;
  const name = "head.json's returnedToMain";
  const fields = exactly(entriesOf(value, name), RETURNED_TO_MAIN_KEYS, name);
  return {
    branch: check(fields.get("branch"), isBranch, `${name} branch is not a branch`),
    at: check(fields.get("at"), isTimestamp, `${name} at is not a time`),
  };
}

export function parseHead(text: string): Head {
  const entries = objectOf(text, "head.json", MAX_LIST_RECORD_BYTES);
  const legacy = hasExactly(entries, LEGACY_HEAD_KEYS);
  const fields = legacy ? entries : exactly(entries, HEAD_KEYS, "head.json");
  return {
    commit: check(fields.get("commit"), isNullableCommit, "head.json's commit is not a full sha"),
    branch: check(fields.get("branch"), isBranch, "head.json's branch is not a branch"),
    version: check(fields.get("version"), isNullableDevVersion, "head.json's version is not dev"),
    checkedAt: check(fields.get("checkedAt"), isTimestamp, "head.json's checkedAt is not a time"),
    failure: check(fields.get("failure"), isFailure, "head.json's failure is not valid"),
    branches: legacy
      ? []
      : check(fields.get("branches"), isBranches, "head.json's branches are not branches"),
    returnedToMain: legacy ? null : parseReturnedToMain(fields.get("returnedToMain")),
  };
}

export function formatSwitchRequest(request: SwitchRequest): string {
  return request.commit === undefined
    ? format(request, LOOK_REQUEST_KEYS)
    : format(request, CHOOSE_REQUEST_KEYS);
}

/** The switch request: `look` with exactly branch and step, `choose` with its commit too. */
export function parseSwitchRequest(text: string): SwitchRequest {
  const name = "The switch request";
  const entries = objectOf(text, name, MAX_RECORD_BYTES);
  const step = check(entries.get("step"), isSwitchStep, `${name}'s step is not look or choose`);
  const fields = exactly(entries, step === "look" ? LOOK_REQUEST_KEYS : CHOOSE_REQUEST_KEYS, name);
  // The branch is checked against the safe-ref rule and the glob by the switch unit itself.
  const branch = check(fields.get("branch"), isString, `${name}'s branch is not text`);
  if (step === "look") return { branch, step };
  const commit = check(fields.get("commit"), isCommit, `${name}'s commit is not a full sha`);
  return { branch, step, commit };
}

export function formatBranchSwitch(record: BranchSwitch): string {
  return format(record, SWITCH_KEYS);
}

export function parseBranchSwitch(text: string): BranchSwitch {
  const fields = fieldsOf(text, SWITCH_KEYS, "switch.json", MAX_LIST_RECORD_BYTES);
  return {
    step: check(fields.get("step"), isSwitchStep, "switch.json's step is not look or choose"),
    branch: check(fields.get("branch"), isBranch, "switch.json's branch is not a branch"),
    commit: check(fields.get("commit"), isNullableCommit, "switch.json's commit is not a full sha"),
    migrationTags: check(
      fields.get("migrationTags"),
      isMigrationTags,
      "switch.json's migrationTags are not migration tags",
    ),
    failure: check(fields.get("failure"), isFailure, "switch.json's failure is not valid"),
    at: check(fields.get("at"), isTimestamp, "switch.json's at is not a time"),
  };
}

export function formatBuilt(built: Built): string {
  return format(built, BUILT_KEYS);
}

export function parseBuilt(text: string): Built {
  const fields = fieldsOf(text, BUILT_KEYS, "built.json");
  return {
    commit: check(fields.get("commit"), isCommit, "built.json's commit is not a full sha"),
    branch: check(fields.get("branch"), isBranch, "built.json's branch is not a branch"),
    version: check(fields.get("version"), isDevVersion, "built.json's version is not dev"),
    tarball: check(
      fields.get("tarball"),
      (value): value is string => isString(value) && TARBALL.test(value),
      "built.json's tarball is not a tarball's name",
    ),
    sha256: check(
      fields.get("sha256"),
      (value): value is string => isString(value) && SHA256.test(value),
      "built.json's sha256 is not a sha256",
    ),
  };
}

export function formatBuildStatus(status: BuildStatus): string {
  return format(
    {
      ...status,
      logTail: status.logTail.slice(-MAX_LOG_TAIL),
      warnings: status.warnings.slice(0, MAX_WARNINGS).map((line) => line.slice(0, MAX_WARNING)),
    },
    STATUS_KEYS,
  );
}

export function parseBuildStatus(text: string): BuildStatus {
  const fields = fieldsOf(text, STATUS_KEYS, "build-status.json");
  return {
    commit: check(fields.get("commit"), isCommit, "build-status.json's commit is not a full sha"),
    version: check(fields.get("version"), isDevVersion, "build-status.json's version is not dev"),
    phase: check(fields.get("phase"), isPhase, "build-status.json's phase is not known"),
    logTail: check(
      fields.get("logTail"),
      (value): value is string => isString(value) && value.length <= MAX_LOG_TAIL,
      "build-status.json's logTail is not valid",
    ),
    warnings: check(
      fields.get("warnings"),
      isWarnings,
      "build-status.json's warnings are not valid",
    ),
    updatedAt: check(
      fields.get("updatedAt"),
      isTimestamp,
      "build-status.json's updatedAt is not a time",
    ),
  };
}
