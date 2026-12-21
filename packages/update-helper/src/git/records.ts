// The files git mode's units write in the build user's state folder (docs/installation/git-mode.md):
// head.json by the git check, built.json and build-status.json by the build. Verify, running as
// root, and the app read them back, so each is parsed strictly, as the request is.
import { isBranchName } from "../update-source.ts";
import { isDevVersion, ProtocolError } from "../protocol.ts";

const COMMIT = /^[0-9a-f]{40}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
/** A tarball's file name, as build-tarball.ts names it. */
const TARBALL = /^nothomealone-[0-9A-Za-z.+-]{5,80}-linux-(?:x64|arm64)\.tar\.gz$/;

export const MAX_RECORD_BYTES = 16 * 1024;
/** The build log's tail a status holds, as the helper's own status detail. */
export const MAX_LOG_TAIL = 2000;
const MAX_FAILURE = 2000;
const MAX_WARNING = 500;
const MAX_WARNINGS = 10;

export function isCommit(value: unknown): value is string {
  return typeof value === "string" && COMMIT.test(value);
}

/** What the git check found: the branch's latest commit, or why it found none. */
export interface Head {
  readonly commit: string | null;
  readonly branch: string;
  /** `<next X.Y.Z>-dev+<sha7>`, null with no commit. */
  readonly version: string | null;
  readonly checkedAt: string;
  /** Why the check failed, null when it found the commit. */
  readonly failure: string | null;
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

const HEAD_KEYS = ["commit", "branch", "version", "checkedAt", "failure"] as const;
const BUILT_KEYS = ["commit", "branch", "version", "tarball", "sha256"] as const;
const STATUS_KEYS = ["commit", "version", "phase", "logTail", "warnings", "updatedAt"] as const;

function format(record: object, keys: readonly string[]): string {
  const entries = new Map(Object.entries(record));
  return `${JSON.stringify(Object.fromEntries(keys.map((key) => [key, entries.get(key)])), null, 2)}\n`;
}

function fieldsOf(text: string, keys: readonly string[], name: string): Map<string, unknown> {
  if (Buffer.byteLength(text) > MAX_RECORD_BYTES) {
    throw new ProtocolError(`${name} is over ${MAX_RECORD_BYTES} bytes`);
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new ProtocolError(`${name} is not JSON`);
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ProtocolError(`${name} is not an object`);
  }
  const entries = new Map(Object.entries(value));
  const same = entries.size === keys.length && keys.every((key) => entries.has(key));
  if (!same) throw new ProtocolError(`${name} must hold exactly ${keys.join(", ")}`);
  return entries;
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

const isPhase = (value: unknown): value is BuildPhase =>
  buildPhases.some((phase) => phase === value);
const isWarnings = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length <= MAX_WARNINGS &&
  value.every((line) => isString(line) && line.length <= MAX_WARNING);

export function formatHead(head: Head): string {
  return format(head, HEAD_KEYS);
}

export function parseHead(text: string): Head {
  const fields = fieldsOf(text, HEAD_KEYS, "head.json");
  return {
    commit: check(fields.get("commit"), isNullableCommit, "head.json's commit is not a full sha"),
    branch: check(fields.get("branch"), isBranch, "head.json's branch is not a branch"),
    version: check(fields.get("version"), isNullableDevVersion, "head.json's version is not dev"),
    checkedAt: check(fields.get("checkedAt"), isTimestamp, "head.json's checkedAt is not a time"),
    failure: check(fields.get("failure"), isFailure, "head.json's failure is not valid"),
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
