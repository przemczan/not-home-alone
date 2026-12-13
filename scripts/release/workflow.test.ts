import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const workflow = await readFile(
  new URL("../../.github/workflows/release.yml", import.meta.url),
  "utf8",
);

describe("the release workflow", () => {
  it("is started by hand only", () => {
    expect(workflow).toMatch(/^on:\n {2}workflow_dispatch:\n/m);
    expect(workflow).not.toMatch(/^ {2}(push|pull_request|release|schedule|workflow_run):/m);
  });

  it("signs in the release-signing environment, with the key in that step's env alone", () => {
    expect(workflow).toContain("environment: release-signing");
    const keyLines = workflow
      .split("\n")
      .filter((line) => line.includes("secrets.RELEASE_SIGNING_KEY"));
    expect(keyLines.map((line) => line.trim())).toEqual([
      "RELEASE_SIGNING_KEY: ${{ secrets.RELEASE_SIGNING_KEY }}",
      "RELEASE_SIGNING_KEY_PREVIOUS: ${{ secrets.RELEASE_SIGNING_KEY_PREVIOUS }}",
    ]);
  });

  it("pins every action to a commit", () => {
    const uses = workflow.split("\n").filter((line) => /^\s*-?\s*uses:/.test(line));

    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) expect(line).toMatch(/uses: [\w.-]+\/[\w.-]+@[0-9a-f]{40} # v\d/);
  });

  it("reads contents only, but where it publishes", () => {
    expect(workflow).toMatch(/^permissions:\n {2}contents: read\n/m);
    expect(workflow.match(/contents: write/g)).toHaveLength(1);
  });
});
