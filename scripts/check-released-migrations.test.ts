import { describe, expect, it } from "vitest";
import {
  checkReleasedMigrations,
  formatProblem,
  type Migrations,
  type Release,
  releasesByCommit,
} from "./check-released-migrations.ts";

/** Migrations with the given tags in order, each SQL file's blob id being `sql:<tag>`. */
function migrations(...tags: string[]): Migrations {
  return {
    entries: tags.map((tag, idx) => ({ idx, tag })),
    sqlBlobs: new Map(tags.map((tag) => [tag, `sql:${tag}`])),
  };
}

function release(name: string, shipped: Migrations): Release {
  return { name, prerelease: name.includes("-"), ...shipped };
}

const RELEASED = migrations("0000_init", "0001_notes");
const NO_EXCEPTIONS = new Map<string, string>();

function check(head: Migrations, ...releases: Release[]): string[] {
  return checkReleasedMigrations({ head, releases, exceptions: NO_EXCEPTIONS }).map(formatProblem);
}

describe("checkReleasedMigrations", () => {
  it("passes when HEAD keeps every released migration and adds new ones", () => {
    expect(
      check(migrations("0000_init", "0001_notes", "0002_chat"), release("v1.0.0", RELEASED)),
    ).toEqual([]);
  });

  it("fails a released migration that HEAD renamed", () => {
    expect(check(migrations("0000_init", "0001_note"), release("v1.0.0", RELEASED))).toEqual([
      "v1.0.0: 0001_notes is missing from HEAD's journal (renamed or removed)",
    ]);
  });

  it("fails a stable release's renumbered migration, but not a beta's", () => {
    const head = migrations("0000_init", "0001_chat", "0001_notes");

    expect(check(head, release("v1.0.0", RELEASED))).toEqual([
      "v1.0.0: 0001_notes renumbered from idx 1 to 2",
    ]);
    expect(check(head, release("v1.0.0-beta.1", RELEASED))).toEqual([]);
  });

  it("fails a released migration whose SQL changed", () => {
    const head = {
      ...RELEASED,
      sqlBlobs: new Map([...RELEASED.sqlBlobs, ["0001_notes", "edited"]]),
    };

    expect(check(head, release("v1.0.0-beta.1", RELEASED))).toEqual([
      "v1.0.0-beta.1: 0001_notes changed SQL",
    ]);
  });

  it("passes a renamed migration listed as a known exception", () => {
    const problems = checkReleasedMigrations({
      head: migrations("0000_init", "0001_note"),
      releases: [release("v1.0.0", RELEASED)],
      exceptions: new Map([["0001_notes", "renamed before the check"]]),
    });

    expect(problems).toEqual([]);
  });

  it("accepts a timestamp tag after the legacy migrations, and fails a legacy one", () => {
    const legacy = Array.from({ length: 64 }, (_, idx) => `${String(idx).padStart(4, "0")}_m`);

    expect(check(migrations(...legacy, "20261221163110_branch_table"))).toEqual([]);
    expect(check(migrations(...legacy, "0064_branch_table"))).toEqual([
      "HEAD: 0064_branch_table (idx 64) needs a timestamp tag, YYYYMMDDHHMMSS_name",
    ]);
  });
});

describe("releasesByCommit", () => {
  it("keeps server release tags only, the stable one where a beta shares its commit", () => {
    const releases = releasesByCommit([
      { name: "v1.1.0-beta.1", commit: "b" },
      { name: "v1.1.0", commit: "b" },
      { name: "v1.0.0", commit: "a" },
      { name: "mobile-v0.8.0", commit: "c" },
      { name: "web-1.26.0_mobile-0.8.0", commit: "c" },
    ]);

    expect(releases).toEqual([
      { name: "v1.1.0", prerelease: false, commit: "b" },
      { name: "v1.0.0", prerelease: false, commit: "a" },
    ]);
  });
});
