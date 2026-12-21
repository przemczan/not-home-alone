import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { helperPaths, type HelperPaths } from "../paths.ts";
import {
  UPDATE_BRANCH_KEY,
  UPDATE_BRANCHES_KEY,
  UPDATE_REPOSITORY_KEY,
  UPDATE_SOURCE_KEY,
} from "../update-source.ts";
import { systemGit, type Git } from "./check.ts";
import {
  formatSwitchRequest,
  parseBranchSwitch,
  parseHead,
  type SwitchRequest,
} from "./records.ts";
import { branchSwitch, JOURNAL_PATH } from "./switch.ts";

// As in check.test.ts, git rewrites config.env's repository to a temporary bare one.
const REPOSITORY = "https://example.com/owner/repo.git";

let root: string;
let origin: string;
let work: string;
let paths: HelperPaths;

function git(cwd: string, ...args: string[]): string {
  return execFileSync(
    "git",
    [
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd, encoding: "utf8" },
  ).trim();
}

/** Commits a journal with these tags and pushes it to `branch`. */
async function commitJournal(branch: string, tags: readonly string[]): Promise<string> {
  const journal = { entries: tags.map((tag, idx) => ({ idx, tag })) };
  await mkdir(join(work, "apps/server/drizzle/meta"), { recursive: true });
  await writeFile(join(work, JOURNAL_PATH), JSON.stringify(journal));
  git(work, "add", "--all");
  git(work, "commit", "--quiet", "--message", `journal ${tags.join(" ")}`);
  git(work, "push", "--quiet", "origin", `HEAD:refs/heads/${branch}`);
  return git(work, "rev-parse", "HEAD");
}

function dependencies(ran: string[] = []) {
  const values = new Map([
    [UPDATE_SOURCE_KEY, "git"],
    [UPDATE_REPOSITORY_KEY, REPOSITORY],
    [UPDATE_BRANCH_KEY, "main"],
    [UPDATE_BRANCHES_KEY, "feature/*"],
  ]);
  const realGit: Git = (args) => {
    ran.push(args.join(" "));
    return systemGit(["-c", `url.${origin}.insteadOf=${REPOSITORY}`, ...args]);
  };
  return {
    paths,
    env: (key: string) => values.get(key),
    now: () => new Date("2026-12-21T10:00:00.000Z"),
    git: realGit,
    log: () => {},
    serviceUser: () => Promise.resolve({ uid: process.getuid?.() ?? 0 }),
  };
}

/** The app's switch request, in its folder as the service user leaves it. */
async function request(switchRequest: SwitchRequest): Promise<void> {
  const folder = paths.branchSwitchRequestMount;
  await mkdir(folder, { recursive: true });
  await chmod(folder, 0o750);
  const file = join(folder, paths.branchSwitchRequestFileName);
  await writeFile(file, formatSwitchRequest(switchRequest));
  await chmod(file, 0o640);
}

async function readSwitch() {
  return parseBranchSwitch(await readFile(paths.branchSwitchFile, "utf8"));
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "git-switch-"));
  paths = helperPaths(root);
  origin = join(root, "origin.git");
  work = join(root, "work");
  await mkdir(work);
  git(root, "init", "--quiet", "--bare", "--initial-branch=main", origin);
  git(work, "init", "--quiet", "--initial-branch=main");
  git(work, "remote", "add", "origin", origin);
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("branchSwitch", () => {
  it("looks at a branch's migration tags, then chooses it", async () => {
    await commitJournal("main", ["0000_families"]);
    const commit = await commitJournal("feature/lists", ["0000_families", "0001_lists"]);

    await request({ branch: "feature/lists", step: "look" });
    expect(await branchSwitch(dependencies())).toBe(0);
    expect(await readSwitch()).toMatchObject({
      step: "look",
      branch: "feature/lists",
      commit,
      migrationTags: ["0000_families", "0001_lists"],
      failure: null,
    });

    await request({ branch: "feature/lists", step: "choose", commit });
    expect(await branchSwitch(dependencies())).toBe(0);
    expect(await readFile(paths.selectedBranchFile, "utf8")).toBe("feature/lists\n");
    expect(parseHead(await readFile(paths.headFile, "utf8"))).toMatchObject({
      branch: "feature/lists",
      commit,
    });
  });

  it.each(["-x", "a..b"])("refuses the name %j before running git", async (branch) => {
    const ran: string[] = [];
    await request({ branch, step: "look" });

    expect(await branchSwitch(dependencies(ran))).toBe(1);
    expect(ran).toEqual([]);
    await expect(stat(paths.branchSwitchFile)).rejects.toThrow("ENOENT");
  });

  it("refuses a branch outside NOTHOMEALONE_UPDATE_BRANCHES before running git", async () => {
    const ran: string[] = [];
    await request({ branch: "release/next", step: "look" });

    expect(await branchSwitch(dependencies(ran))).toBe(1);
    expect(ran).toEqual([]);
    expect((await readSwitch()).failure).toContain("NOTHOMEALONE_UPDATE_BRANCHES");
  });

  it("refuses to choose a commit other than the one looked at", async () => {
    await commitJournal("main", ["0000_families"]);
    await commitJournal("feature/lists", ["0000_families", "0001_lists"]);
    await request({ branch: "feature/lists", step: "look" });
    expect(await branchSwitch(dependencies())).toBe(0);

    await request({ branch: "feature/lists", step: "choose", commit: "f".repeat(40) });
    expect(await branchSwitch(dependencies())).toBe(1);
    expect((await readSwitch()).failure).toContain("not the branch looked at last");
    await expect(stat(paths.selectedBranchFile)).rejects.toThrow("ENOENT");
  });
});
