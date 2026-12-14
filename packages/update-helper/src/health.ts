// Whether a release that was just started runs well (docs/installation/updates-and-backups.md#the-helper-service):
// the health endpoint answers 200 and /api/meta names the release expected, within a minute; then
// the service stays active, without systemd restarting it, for half a minute more.
import { readFile } from "node:fs/promises";
import { APP_UNIT, type HelperPaths } from "./paths.ts";
import type { Runner } from "./runner.ts";

export type HealthOutcome =
  { readonly healthy: true } | { readonly healthy: false; readonly detail: string };

/** Checks the started service runs `version` and keeps running. */
export type HealthCheck = (version: string) => Promise<HealthOutcome>;

export interface HealthTimings {
  /** How long the service has to answer, from the check's start. */
  readonly readyWithinMs: number;
  readonly pollEveryMs: number;
  /** How long it must then stay active with no restart. */
  readonly stayUpForMs: number;
  readonly requestTimeoutMs: number;
}

export const HEALTH_TIMINGS: HealthTimings = {
  readyWithinMs: 60_000,
  pollEveryMs: 1_000,
  stayUpForMs: 30_000,
  requestTimeoutMs: 5_000,
};

export interface HealthCheckOptions {
  readonly paths: HelperPaths;
  readonly runner: Runner;
  readonly timings?: HealthTimings;
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
}

const DEFAULT_PORT = 8470;
const HEALTH_PATH = "/api/v1/health";
const META_PATH = "/api/meta";

/**
 * The loopback address of the app's port: the apply unit may talk to localhost only. The app
 * listens on 127.0.0.1 by default; one listening on IPv6 loopback alone is reached there.
 */
export async function serviceAddress(configFile: string): Promise<string> {
  let text = "";
  try {
    text = await readFile(configFile, "utf8");
  } catch {
    // No config.env: the app runs with its defaults.
  }
  const values = environmentValues(text);
  const port = Number(values.get("LISTEN_PORT"));
  const listenPort = Number.isInteger(port) && port > 0 && port < 65_536 ? port : DEFAULT_PORT;
  const host = values.get("LISTEN_HOST");
  const loopback = host === "::1" ? "[::1]" : "127.0.0.1";
  return `http://${loopback}:${String(listenPort)}`;
}

/** `KEY=VALUE` lines as systemd's EnvironmentFile= reads them, as far as the installer writes them. */
function environmentValues(text: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("#") || line.startsWith(";")) continue;
    const equals = line.indexOf("=");
    if (equals <= 0) continue;
    const value = line.slice(equals + 1).trim();
    const first = value[0];
    const quoted = value.length >= 2 && (first === '"' || first === "'") && value.endsWith(first);
    values.set(line.slice(0, equals).trim(), quoted ? value.slice(1, -1) : value);
  }
  return values;
}

interface UnitState {
  readonly activeState: string;
  readonly restarts: string;
}

async function unitState(runner: Runner): Promise<UnitState | null> {
  const { exitCode, stdout } = await runner([
    "systemctl",
    "show",
    "-p",
    "ActiveState",
    "-p",
    "NRestarts",
    APP_UNIT,
  ]);
  if (exitCode !== 0) return null;
  const values = environmentValues(stdout);
  const activeState = values.get("ActiveState");
  const restarts = values.get("NRestarts");
  if (activeState === undefined || restarts === undefined) return null;
  return { activeState, restarts };
}

/** The answer's status and body, or null when there is none in time. */
async function answer(
  url: string,
  timeoutMs: number,
): Promise<{ status: number; body: string } | null> {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "manual",
    });
    return { status: response.status, body: await response.text() };
  } catch {
    return null;
  }
}

function releaseOf(body: string): unknown {
  try {
    const value: unknown = JSON.parse(body);
    return typeof value === "object" && value !== null
      ? Object.getOwnPropertyDescriptor(value, "release")?.value
      : undefined;
  } catch {
    return undefined;
  }
}

/** True once /api/v1/health answers 200 and /api/meta names `version`. */
async function serves(base: string, version: string, timeoutMs: number): Promise<boolean> {
  const health = await answer(`${base}${HEALTH_PATH}`, timeoutMs);
  if (health?.status !== 200) return false;
  const meta = await answer(`${base}${META_PATH}`, timeoutMs);
  return meta?.status === 200 && releaseOf(meta.body) === version;
}

/** The real check, against the service on this machine. */
export function serviceHealthCheck(options: HealthCheckOptions): HealthCheck {
  const timings = options.timings ?? HEALTH_TIMINGS;
  const now = options.now ?? Date.now;
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  return async (version) => {
    const base = await serviceAddress(options.paths.configFile);
    const readyBy = now() + timings.readyWithinMs;
    while (!(await serves(base, version, timings.requestTimeoutMs))) {
      if (now() >= readyBy) {
        return {
          healthy: false,
          detail: `The service didn't answer as ${version} at ${base} within ${timings.readyWithinMs / 1000} s`,
        };
      }
      await sleep(timings.pollEveryMs);
    }
    const first = await unitState(options.runner);
    if (first?.activeState !== "active") {
      return { healthy: false, detail: `${APP_UNIT} is not active once it answered` };
    }
    const upUntil = now() + timings.stayUpForMs;
    while (now() < upUntil) {
      await sleep(timings.pollEveryMs);
      const state = await unitState(options.runner);
      if (state?.activeState !== "active" || state.restarts !== first.restarts) {
        return {
          healthy: false,
          detail: `${APP_UNIT} stopped or was restarted within ${timings.stayUpForMs / 1000} s of answering`,
        };
      }
    }
    return { healthy: true };
  };
}
