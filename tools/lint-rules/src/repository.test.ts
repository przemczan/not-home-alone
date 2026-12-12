import { expect, test } from "vitest";
import { workspacePatternsOf } from "./repository.ts";

test("the workspace patterns are the packages: list of pnpm-workspace.yaml", () => {
  const workspaceFile = [
    "packages:",
    "  - apps/*",
    "",
    "  # Shared code.",
    '  - "packages/*"',
    "  - tools/lint-rules # the boundary rules",
    "",
    "saveExact: true",
    "allowBuilds:",
    "  - not-a-workspace",
  ].join("\n");

  expect(workspacePatternsOf(workspaceFile)).toEqual(["apps/*", "packages/*", "tools/lint-rules"]);
});

test("a file without a packages: list has no workspaces", () => {
  expect(workspacePatternsOf("saveExact: true\n")).toEqual([]);
});
