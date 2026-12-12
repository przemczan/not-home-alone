import { test, expect } from "vitest";
import type { Workspace } from "./repository.ts";
import { workspaceBoundaryViolation } from "./workspace-boundaries.ts";

const web: Workspace = { name: "@nothomealone/web", directory: "apps/web", kind: "app" };
const service: Workspace = {
  name: "@nothomealone/service",
  directory: "apps/server",
  kind: "app",
};
const contracts: Workspace = {
  name: "@nothomealone/contracts",
  directory: "packages/contracts",
  kind: "package",
};
const lintRules: Workspace = {
  name: "@nothomealone/lint-rules",
  directory: "tools/lint-rules",
  kind: "tool",
};

test("a package is imported by its name", () => {
  expect(workspaceBoundaryViolation(web, contracts, false)).toBeUndefined();
  expect(workspaceBoundaryViolation(web, contracts, true)).toMatch(
    /reaches into packages\/contracts by a relative path; import "@nothomealone\/contracts"/,
  );
});

test("an app is never imported, by name or by path", () => {
  for (const isRelative of [false, true]) {
    expect(workspaceBoundaryViolation(web, service, isRelative)).toMatch(
      /apps\/server is run, never imported/,
    );
  }
  expect(workspaceBoundaryViolation(contracts, service, true)).toMatch(/never imported/);
  expect(workspaceBoundaryViolation(undefined, service, true)).toMatch(/never imported/);
});

test("a tool is run by the root's config files alone", () => {
  expect(workspaceBoundaryViolation(undefined, lintRules, true)).toBeUndefined();
  expect(workspaceBoundaryViolation(web, lintRules, true)).toMatch(
    /tools\/lint-rules is run, never imported/,
  );
  expect(workspaceBoundaryViolation(contracts, lintRules, false)).toMatch(/never imported/);
});

test("a workspace imports itself freely", () => {
  expect(workspaceBoundaryViolation(service, service, true)).toBeUndefined();
  expect(workspaceBoundaryViolation(contracts, contracts, false)).toBeUndefined();
});
