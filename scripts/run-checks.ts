/**
 * Runs the checks that what changed since main needs, each step timed, and ends with one line per
 * step. The Project's `test` command in The Office runs it. A run over its target gets a warning
 * and doesn't fail, as other work on the same computer slows it down too
 * (docs/architecture/research/checks-duration.md#noticing-growth).
 *
 * Usage: node scripts/run-checks.ts
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

/** What the web and server checks don't read. */
const OUTSIDE_WEB_AND_SERVER = /^(docs\/|apps\/mobile\/(androidApp|api-client|shared|gradle)\/)/;
/** What the mobile check reads, but for the server's notification types, which a unit test checks too. */
const MOBILE = /^(apps\/mobile\/|packages\/(contracts|translations)\/)/;

export interface Step {
  readonly name: string;
  /** The script of package.json it runs. */
  readonly script: string;
}

const WEB_AND_SERVER_STEPS: readonly Step[] = [
  { name: "Lint", script: "lint" },
  { name: "Typecheck", script: "typecheck" },
  { name: "Format check", script: "format:check" },
  { name: "Build", script: "build" },
  { name: "Unit tests", script: "test" },
  { name: "Browser tests", script: "test:e2e" },
];
const MOBILE_STEPS: readonly Step[] = [{ name: "Mobile check", script: "mobile:check" }];

export interface NeededChecks {
  readonly webAndServer: boolean;
  readonly mobile: boolean;
}

/** The checks a change to these files needs; every check when the files aren't known (null). */
export function neededChecks(files: readonly string[] | null): NeededChecks {
  if (files === null) return { webAndServer: true, mobile: true };
  return {
    webAndServer: files.some((file) => !OUTSIDE_WEB_AND_SERVER.test(file)),
    mobile: files.some((file) => MOBILE.test(file)),
  };
}

export type Outcome = "passed" | "failed" | "not run" | "not needed";

export interface StepResult {
  readonly name: string;
  readonly outcome: Outcome;
  readonly seconds: number;
}

export interface StepRunner {
  /** Runs a script of package.json; whether it passed. */
  readonly run: (script: string) => boolean;
  /** The time now, in milliseconds. */
  readonly now: () => number;
  readonly log: (line: string) => void;
}

/** Runs steps in order. After one fails, the rest aren't run. */
function runInOrder(steps: readonly Step[], needed: boolean, runner: StepRunner): StepResult[] {
  let failed = false;
  return steps.map(({ name, script }) => {
    if (!needed) return { name, outcome: "not needed", seconds: 0 };
    if (failed) return { name, outcome: "not run", seconds: 0 };
    const start = runner.now();
    const passed = runner.run(script);
    failed = !passed;
    const seconds = (runner.now() - start) / 1000;
    const outcome = passed ? "passed" : "failed";
    // Also as each step ends, for a run that is stopped before its summary.
    runner.log(`${name}: ${outcome} in ${duration(seconds)}`);
    return { name, outcome, seconds };
  });
}

/** Runs the needed checks. The mobile check runs also after a web or server step failed. */
export function runChecks(needed: NeededChecks, runner: StepRunner): StepResult[] {
  return [
    ...runInOrder(WEB_AND_SERVER_STEPS, needed.webAndServer, runner),
    ...runInOrder(MOBILE_STEPS, needed.mobile, runner),
  ];
}

export interface Target {
  readonly run: string;
  readonly minutes: number;
}

/** The time a run should stay within; `coldGradle` when Gradle has yet to download everything. */
export function targetOf(needed: NeededChecks, coldGradle: boolean): Target {
  if (!needed.mobile) return { run: "a run without the mobile check", minutes: 10 };
  return coldGradle
    ? { run: "a run that starts with empty Gradle folders", minutes: 16 }
    : { run: "a run with the mobile check", minutes: 15 };
}

function duration(seconds: number): string {
  const whole = Math.round(seconds);
  return whole < 60 ? `${whole} s` : `${Math.floor(whole / 60)} min ${whole % 60} s`;
}

/** One line per step and the total, then a warning when the total is over the target. */
export function summary(results: readonly StepResult[], target: Target): string[] {
  const total = results.reduce((sum, { seconds }) => sum + seconds, 0);
  const width = Math.max(...results.map(({ name }) => name.length)) + 2;
  const lines = results.map(({ name, outcome, seconds }) => {
    const ran = outcome === "passed" || outcome === "failed";
    return `${name.padEnd(width)}${outcome}${ran ? ` in ${duration(seconds)}` : ""}`;
  });
  lines.push(`${"Total".padEnd(width)}${duration(total)}`);
  if (total > target.minutes * 60) {
    lines.push(
      `Warning: over the target of ${target.minutes} minutes for ${target.run}. ` +
        "See docs/architecture/research/checks-duration.md.",
    );
  }
  return lines;
}

function git(...args: readonly string[]): string | null {
  try {
    return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return null;
  }
}

/** The files changed since the branch left main, uncommitted ones included; null when git can't tell. */
function changedFiles(): string[] | null {
  const base = git("merge-base", "HEAD", "origin/main") ?? git("merge-base", "HEAD", "main");
  if (base === null) return null;
  const files = git("diff", "--name-only", "-z", base.trim());
  return files === null ? null : files.split("\0").filter((file) => file !== "");
}

/** Whether Gradle has downloaded no dependency yet, as in a new run environment. */
function gradleIsCold(): boolean {
  const gradleHome = process.env["GRADLE_USER_HOME"] ?? path.join(homedir(), ".gradle");
  return !existsSync(path.join(gradleHome, "caches/modules-2"));
}

function main(): void {
  const needed = neededChecks(changedFiles());
  const target = targetOf(needed, gradleIsCold());
  const results = runChecks(needed, {
    run: (script) => spawnSync("pnpm", [script], { stdio: "inherit" }).status === 0,
    now: () => performance.now(),
    log: (line) => {
      console.log(line);
    },
  });
  console.log(["", ...summary(results, target)].join("\n"));
  if (results.some(({ outcome }) => outcome === "failed")) process.exitCode = 1;
}

if (import.meta.main) {
  main();
}
