import { describe, expect, it } from "vitest";
import {
  neededChecks,
  runChecks,
  summary,
  targetOf,
  type NeededChecks,
  type StepResult,
} from "./run-checks.ts";

const everything: NeededChecks = { webAndServer: true, mobile: true };

/** Runs the checks with each step taking 10 s, and those in `failing` failing. */
function run(needed: NeededChecks, failing: readonly string[] = []) {
  const scripts: string[] = [];
  let now = 0;
  const results = runChecks(needed, {
    run: (script) => {
      scripts.push(script);
      now += 10_000;
      return !failing.includes(script);
    },
    now: () => now,
    log: () => undefined,
  });
  return { scripts, results };
}

describe("neededChecks", () => {
  it.each([
    ["the server", ["apps/server/src/app.ts"], true, false],
    ["the mobile app's code", ["apps/mobile/shared/build.gradle.kts"], false, true],
    ["the mobile app's scripts", ["apps/mobile/scripts/gradle.ts"], true, true],
    ["contracts", ["packages/contracts/src/index.ts"], true, true],
    ["translations", ["packages/translations/locales/en/chat.json"], true, true],
    ["docs", ["docs/README.md"], false, false],
    ["docs and the server", ["docs/README.md", "apps/server/src/app.ts"], true, false],
    ["nothing", [], false, false],
    ["files git can't name", null, true, true],
  ])("for a change to %s", (_, files, webAndServer, mobile) => {
    expect(neededChecks(files)).toEqual({ webAndServer, mobile });
  });
});

describe("runChecks", () => {
  it("runs every needed step in order, timed", () => {
    const { scripts, results } = run(everything);

    expect(scripts).toEqual([
      "lint",
      "typecheck",
      "format:check",
      "build",
      "test",
      "test:e2e",
      "mobile:check",
    ]);
    expect(results.every(({ outcome, seconds }) => outcome === "passed" && seconds === 10)).toBe(
      true,
    );
  });

  it("stops the web and server steps at the first failure, and still runs the mobile check", () => {
    const { scripts, results } = run(everything, ["typecheck"]);

    expect(scripts).toEqual(["lint", "typecheck", "mobile:check"]);
    expect(results.map(({ outcome }) => outcome)).toEqual([
      "passed",
      "failed",
      "not run",
      "not run",
      "not run",
      "not run",
      "passed",
    ]);
  });

  it("leaves out what isn't needed", () => {
    expect(run({ webAndServer: false, mobile: true }).scripts).toEqual(["mobile:check"]);
  });
});

describe("summary", () => {
  const results: readonly StepResult[] = [
    { name: "Lint", outcome: "passed", seconds: 16.4 },
    { name: "Unit tests", outcome: "failed", seconds: 584 },
    { name: "Browser tests", outcome: "not run", seconds: 0 },
  ];

  it("has one line per step, and warns when the run is over its target", () => {
    const target = targetOf({ webAndServer: true, mobile: false }, false);

    expect(summary(results, target)).toEqual([
      "Lint           passed in 16 s",
      "Unit tests     failed in 9 min 44 s",
      "Browser tests  not run",
      "Total          10 min 0 s",
      "Warning: over the target of 10 minutes for a run without the mobile check. " +
        "See docs/architecture/research/checks-duration.md.",
    ]);
  });

  it("allows a run with the mobile check more time, the most when Gradle starts empty", () => {
    expect(targetOf(everything, false).minutes).toBe(15);
    expect(targetOf(everything, true).minutes).toBe(16);
    expect(summary(results, targetOf(everything, false)).join("\n")).not.toContain("Warning");
  });
});
