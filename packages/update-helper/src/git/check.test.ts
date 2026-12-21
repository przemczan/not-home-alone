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
import { gitCheck, systemGit, type Git } from "./check.ts";
import { parseHead } from "./records.ts";

// config.env names only https, ssh or git@ repositories; git rewrites this one to the temporary
// bare repository, as a mirror's insteadOf would, so the check runs real git end to end.
const REPOSITORY = "https://example.com/owner/repo.git";

let root: string;
let origin: string;
let work: string;
let paths: HelperPaths;
let logged: string[];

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

async function commit(message: string, branch = "main"): Promise<string> {
  await writeFile(join(work, "file.txt"), `${message}\n`);
  git(work, "add", "--all");
  git(work, "commit", "--quiet", "--message", message);
  git(work, "push", "--quiet", "--tags", "origin", `HEAD:refs/heads/${branch}`);
  return git(work, "rev-parse", "HEAD");
}

function dependencies(branch: string, ran: string[] = [], allowedBranches = "*") {
  const values = new Map([
    [UPDATE_SOURCE_KEY, "git"],
    [UPDATE_REPOSITORY_KEY, REPOSITORY],
    [UPDATE_BRANCH_KEY, branch],
    [UPDATE_BRANCHES_KEY, allowedBranches],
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
    log: (line: string) => logged.push(line),
  };
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "git-check-"));
  paths = helperPaths(root);
  logged = [];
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

describe("gitCheck", () => {
  it("writes the branch's head with the next release's dev version and the allowed branches", async () => {
    await commit("chore: start");
    git(work, "tag", "v1.2.0");
    await commit("feat: lists", "feature/lists");
    await commit("fix: other", "other");
    const head = await commit("feat: plan the week");

    expect(await gitCheck(dependencies("main", [], "feature/*"))).toBe(0);
    expect(parseHead(await readFile(paths.headFile, "utf8"))).toEqual({
      commit: head,
      branch: "main",
      version: `1.3.0-dev+${head.slice(0, 7)}`,
      checkedAt: "2026-12-21T10:00:00.000Z",
      failure: null,
      branches: ["feature/lists", "main"],
      returnedToMain: null,
    });
    expect(await readFile(paths.selectedBranchFile, "utf8")).toBe("main\n");
  });

  it("goes back to main when the selected branch is deleted, and says so until main is installed", async () => {
    await commit("chore: start");
    await commit("feat: lists", "feature/lists");
    expect(await gitCheck(dependencies("feature/lists"))).toBe(0);
    git(work, "push", "--quiet", "origin", "--delete", "feature/lists");

    expect(await gitCheck(dependencies("feature/lists"))).toBe(0);
    const returned = parseHead(await readFile(paths.headFile, "utf8"));
    expect(returned).toMatchObject({
      branch: "main",
      returnedToMain: { branch: "feature/lists", at: "2026-12-21T10:00:00.000Z" },
    });
    expect(await readFile(paths.selectedBranchFile, "utf8")).toBe("main\n");

    // Installed: the running release is a build of main.
    await mkdir(paths.currentRelease, { recursive: true });
    await writeFile(join(paths.currentRelease, "BRANCH"), "main\n");
    expect(await gitCheck(dependencies("feature/lists"))).toBe(0);
    expect(parseHead(await readFile(paths.headFile, "utf8")).returnedToMain).toBeNull();
  });

  it("runs no hook, even one the clone's own config names", async () => {
    // A remote's hooks never travel with a clone; what could reach the build user is a hooks
    // folder named in the clone's config. A fetch that moves a ref would run its
    // reference-transaction hook, but the check's `-c core.hooksPath=/dev/null` wins.
    await commit("chore: start");
    expect(await gitCheck(dependencies("main"))).toBe(0);
    const hooks = join(root, "hooks");
    const marker = join(root, "hook-ran");
    await mkdir(hooks);
    await writeFile(join(hooks, "reference-transaction"), `#!/bin/sh\ntouch '${marker}'\n`);
    await chmod(join(hooks, "reference-transaction"), 0o755);
    git(paths.buildRepository, "config", "core.hooksPath", hooks);
    const head = await commit("fix: keep the week");

    expect(await gitCheck(dependencies("main"))).toBe(0);
    expect(parseHead(await readFile(paths.headFile, "utf8")).commit).toBe(head);
    await expect(stat(marker)).rejects.toThrow("ENOENT");
  });

  it.each(["-x", "a..b"])("refuses the branch %j before running git", async (branch) => {
    const ran: string[] = [];

    expect(await gitCheck(dependencies(branch, ran))).toBe(1);
    expect(ran).toEqual([]);
    await expect(stat(paths.headFile)).rejects.toThrow("ENOENT");
  });
});
