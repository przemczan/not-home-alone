// What the app and the helper say to each other through files: the app's request and the helper's
// status (docs/installation/updates-and-backups.md#the-helper-service). Both are parsed strictly
// by hand, as the helper reads the request as root from a file the service user wrote.

export const PROTOCOL_FORMAT = 1;

export const updateStates = [
  "running",
  "succeeded",
  "rolled-back",
  "failed",
  "interrupted",
] as const;
export type UpdateState = (typeof updateStates)[number];

/**
 * `downloading`, and in git mode `building`, are the app's own steps; the helper's status starts at
 * `checking`.
 */
export const updateSteps = [
  "downloading",
  "building",
  "checking",
  "backing-up",
  "installing",
  "restarting",
  "rolling-back",
] as const;
export type UpdateStep = (typeof updateSteps)[number];

export const updateReasons = [
  "switched-off",
  "busy",
  "interrupted",
  "bad-request",
  "download-missing",
  /** In git mode, the app's own: the build failed, or made another commit than the one asked. */
  "build-failed",
  "too-large",
  "no-space",
  "no-pinned-keys",
  "bad-signature",
  "checksum-mismatch",
  "not-newer",
  /** In git mode: the build is of the commit that runs now. */
  "same-commit",
  "wrong-architecture",
  "unsafe-archive",
  "migrations-missing",
  "rollback-unsafe",
  "backup-failed",
  "install-failed",
  "start-failed",
  "unhealthy",
  "rollback-failed",
] as const;
export type UpdateReason = (typeof updateReasons)[number];

export interface UpdateRequest {
  readonly format: typeof PROTOCOL_FORMAT;
  readonly requestId: string;
  readonly version: string;
}

export interface UpdateStatus {
  readonly format: typeof PROTOCOL_FORMAT;
  readonly requestId: string;
  readonly fromVersion: string;
  readonly toVersion: string;
  readonly state: UpdateState;
  readonly step: UpdateStep;
  readonly reason: UpdateReason | null;
  /** A line for the admin and the log, such as the manual commands after a failed rollback. */
  readonly detail: string | null;
  /** The pre-update snapshot's path, once taken. */
  readonly snapshot: string | null;
  readonly startedAt: string;
  readonly updatedAt: string;
  readonly finishedAt: string | null;
}

export class ProtocolError extends Error {
  override readonly name = "ProtocolError";
}

const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/**
 * X.Y.Z, and for a beta a pre-release part of dot-separated identifiers (SemVer 2.0.0 §9): letters,
 * digits and hyphens, a number with no leading zero. No build metadata, which no release carries.
 */
const VERSION =
  /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})(?:-(?:0|[1-9]\d{0,8}|\d*[A-Za-z-][0-9A-Za-z-]{0,19})(?:\.(?:0|[1-9]\d{0,8}|\d*[A-Za-z-][0-9A-Za-z-]{0,19})){0,3})?$/;
/** A development build's `<next X.Y.Z>-dev+<sha7>` (scripts/release/app-versions.ts `--dev`). */
const DEV_VERSION = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})-dev\+[0-9a-f]{7}$/;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const MAX_DETAIL = 2000;
const MAX_PATH = 4096;

export const MAX_REQUEST_BYTES = 4096;

export function isRequestId(value: unknown): value is string {
  return typeof value === "string" && REQUEST_ID.test(value);
}

/** X.Y.Z with no leading zeros, as a release is tagged, or a beta's X.Y.Z-beta.N. */
export function isVersion(value: unknown): value is string {
  return typeof value === "string" && VERSION.test(value);
}

/** A git-mode build's version, X.Y.Z-dev+<sha7>, which only a test instance in git mode installs. */
export function isDevVersion(value: unknown): value is string {
  return typeof value === "string" && DEV_VERSION.test(value);
}

/** A version a request or a status may name: a release's, a beta's or a git-mode build's. */
export function isRunVersion(value: unknown): value is string {
  return isVersion(value) || isDevVersion(value);
}

function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return list.some((item) => item === value);
}

function objectWithKeys(text: string, keys: readonly string[], name: string): Map<string, unknown> {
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
  const unexpected = [...entries.keys()].filter((key) => !keys.includes(key));
  const missing = keys.filter((key) => !entries.has(key));
  if (unexpected.length > 0 || missing.length > 0) {
    throw new ProtocolError(`${name} must hold exactly ${keys.join(", ")}`);
  }
  return entries;
}

function nullableString(
  value: unknown,
  test: (text: string) => boolean,
  field: string,
): string | null {
  if (value === null) return null;
  if (typeof value === "string" && test(value)) return value;
  throw new ProtocolError(`The status's ${field} is not valid`);
}

const REQUEST_KEYS = ["format", "requestId", "version"] as const;

export function formatRequest(request: UpdateRequest): string {
  return `${JSON.stringify({
    format: request.format,
    requestId: request.requestId,
    version: request.version,
  })}\n`;
}

/** Reads the app's request: at most 4 KiB, exactly its three fields, each well-formed. */
export function parseRequest(text: string): UpdateRequest {
  if (Buffer.byteLength(text) > MAX_REQUEST_BYTES) {
    throw new ProtocolError(`The request is over ${MAX_REQUEST_BYTES} bytes`);
  }
  const fields = objectWithKeys(text, REQUEST_KEYS, "The request");
  const format = fields.get("format");
  const requestId = fields.get("requestId");
  const version = fields.get("version");
  if (format !== PROTOCOL_FORMAT) throw new ProtocolError(`The request's format is not 1`);
  if (!isRequestId(requestId)) throw new ProtocolError("The request's requestId is not a UUID");
  if (!isRunVersion(version)) {
    throw new ProtocolError("The request's version is not X.Y.Z or X.Y.Z-dev+<sha7>");
  }
  return { format, requestId, version };
}

const STATUS_KEYS = [
  "format",
  "requestId",
  "fromVersion",
  "toVersion",
  "state",
  "step",
  "reason",
  "detail",
  "snapshot",
  "startedAt",
  "updatedAt",
  "finishedAt",
] as const;

export function formatStatus(status: UpdateStatus): string {
  return `${JSON.stringify(
    Object.fromEntries(STATUS_KEYS.map((key) => [key, status[key]])),
    null,
    2,
  )}\n`;
}

/** Reads the helper's status strictly; the app trusts nothing it can't parse. */
export function parseStatus(text: string): UpdateStatus {
  const fields = objectWithKeys(text, STATUS_KEYS, "The status");
  const field = (key: (typeof STATUS_KEYS)[number]): unknown => fields.get(key);
  const format = field("format");
  const requestId = field("requestId");
  const fromVersion = field("fromVersion");
  const toVersion = field("toVersion");
  const state = field("state");
  const step = field("step");
  const reason = field("reason");
  const startedAt = field("startedAt");
  const updatedAt = field("updatedAt");
  if (format !== PROTOCOL_FORMAT) throw new ProtocolError("The status's format is not 1");
  if (!isRequestId(requestId)) throw new ProtocolError("The status's requestId is not a UUID");
  if (!isRunVersion(fromVersion) || !isRunVersion(toVersion)) {
    throw new ProtocolError("The status's versions are not X.Y.Z");
  }
  if (!isOneOf(updateStates, state)) throw new ProtocolError("The status's state is not known");
  if (!isOneOf(updateSteps, step)) throw new ProtocolError("The status's step is not known");
  if (reason !== null && !isOneOf(updateReasons, reason)) {
    throw new ProtocolError("The status's reason is not known");
  }
  if (typeof startedAt !== "string" || !TIMESTAMP.test(startedAt)) {
    throw new ProtocolError("The status's startedAt is not a timestamp");
  }
  if (typeof updatedAt !== "string" || !TIMESTAMP.test(updatedAt)) {
    throw new ProtocolError("The status's updatedAt is not a timestamp");
  }
  return {
    format,
    requestId,
    fromVersion,
    toVersion,
    state,
    step,
    reason,
    detail: nullableString(field("detail"), (value) => value.length <= MAX_DETAIL, "detail"),
    snapshot: nullableString(field("snapshot"), (value) => value.length <= MAX_PATH, "snapshot"),
    startedAt,
    updatedAt,
    finishedAt: nullableString(field("finishedAt"), (value) => TIMESTAMP.test(value), "finishedAt"),
  };
}
