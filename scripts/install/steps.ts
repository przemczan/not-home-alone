// Steps the installer's tests share: installing a fake release, reading the fake root, the shim log.
import { appendFileSync, existsSync, readFileSync, readlinkSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect } from "vitest";
import {
  listTree,
  makeRelease,
  runScript,
  type FakeReleaseOptions,
  type RunOptions,
  type Sandbox,
  type ScriptRun,
} from "./harness.ts";

export const origin = "https://home.example.org";

/** The options of an install that asks nothing. */
export const unattended = ["--yes", "--public-origin", origin] as const;

/** Runs a release's own installer, `installer/install.sh`. */
export function install(
  sandbox: Sandbox,
  release: string,
  args: readonly string[] = unattended,
  options: RunOptions = {},
): ScriptRun {
  return runScript(sandbox, join(release, "installer/install.sh"), args, options);
}

/** Makes a release and installs it, unattended; throws with its output when it fails. */
export function installVersion(
  sandbox: Sandbox,
  release: FakeReleaseOptions | string,
  args: readonly string[] = unattended,
  options: RunOptions = {},
): { readonly release: string; readonly ran: ScriptRun } {
  const folder =
    typeof release === "string"
      ? makeRelease(sandbox, { version: release })
      : makeRelease(sandbox, release);
  const ran = install(sandbox, folder, args, options);
  if (ran.status !== 0)
    throw new Error(`installing failed (${ran.status}):\n${ran.stdout}\n${ran.stderr}`);
  return { release: folder, ran };
}

/** A first install of 1.0.0, unattended. */
export function firstInstall(sandbox: Sandbox): {
  readonly release: string;
  readonly ran: ScriptRun;
} {
  return installVersion(sandbox, "1.0.0");
}

export function exists(sandbox: Sandbox, path: string): boolean {
  return existsSync(join(sandbox.root, path));
}

export function readText(sandbox: Sandbox, path: string): string {
  return readFileSync(join(sandbox.root, path), "utf8");
}

export function readBytes(sandbox: Sandbox, path: string): Buffer {
  return readFileSync(join(sandbox.root, path));
}

/** A path's mode, in octal, such as "640". */
export function modeOf(sandbox: Sandbox, path: string): string {
  return (statSync(join(sandbox.root, path)).mode & 0o777).toString(8);
}

export function linkOf(sandbox: Sandbox, path: string): string {
  return readlinkSync(join(sandbox.root, path));
}

/** Gives a path an owner in the chown shim's ledger, as if chown had run, such as before a run. */
export function recordOwner(
  sandbox: Sandbox,
  path: string,
  owner: string,
  recursive = false,
): void {
  appendFileSync(
    join(sandbox.shims, "state/owners"),
    `${recursive ? "R" : "-"} ${owner} ${join(sandbox.root, path)}\n`,
  );
}

/** The index of the first log line starting with a prefix; fails the test when there is none. */
export function lineIndex(log: readonly string[], prefix: string, from = 0): number {
  const index = log.findIndex((line, position) => position >= from && line.startsWith(prefix));
  expect(index, `no shim call starting "${prefix}" in:\n${log.join("\n")}`).toBeGreaterThanOrEqual(
    0,
  );
  return index;
}

/** Expects a run to exit with a status and leave the fake root exactly as it was. */
export function expectRefused(
  sandbox: Sandbox,
  before: readonly string[],
  ran: ScriptRun,
  status: 1 | 2 = 1,
): void {
  expect(ran.status, ran.stderr).toBe(status);
  expect(listTree(sandbox.root)).toEqual(before);
}
