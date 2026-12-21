import {
  problemMediaType,
  problemTypes,
  type ProblemType,
  type UpdatesOverview,
} from "@nothomealone/contracts";
import { writeFile } from "node:fs/promises";
import { formatHead, GIT_CHECK_UNIT } from "@nothomealone/update-helper";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { makeFamily, type Family } from "../../../test/support/members.ts";
import { repositoryJournal } from "../../test-support/signed-release.ts";
import { FakeClock } from "../../test-support/fake-clock.ts";
import {
  apiHeaders,
  migratedDatabase,
  migrationsFolder,
  silentLogger,
} from "../../test-support/test-app.ts";
import {
  fakeSwitchUnit,
  FakeSystemctl,
  MACHINE_COMMIT,
  scriptInstallMachine,
} from "../../test-support/update-machine.ts";
import { AuditLog } from "../audit/audit-log.ts";
import { loadConfig } from "../config.ts";
import { journalTags } from "../database/migration-tags.ts";
import { ensureInstanceFamily } from "../family.ts";
import type { Fetch } from "./release-download.ts";
import { HelperUpdateService } from "./update-service.ts";

const RUNNING = "1.2.0";
const REPOSITORY = "family-apps/nothomealone";
const overviewUrl = "/api/v1/updates";
const checkUrl = "/api/v1/updates/check";
const settingsUrl = "/api/v1/updates/settings";

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

/**
 * GitHub's latest-release API for REPOSITORY, answering `version`, and its list of releases,
 * answering `beta` above it; it counts the requests.
 */
class FakeGitHub {
  requests = 0;
  version = "1.3.0";
  beta = "1.4.0-beta.1";
  failing = false;

  readonly fetch: Fetch = (input) => {
    this.requests += 1;
    if (this.failing) return Promise.reject(new TypeError("fetch failed"));
    const url = input instanceof Request ? input.url : String(input);
    const releases = `https://api.github.com/repos/${REPOSITORY}/releases`;
    if (url === `${releases}/latest`) {
      return Promise.resolve(Response.json(this.#release(this.version, false)));
    }
    if (url === `${releases}?per_page=10`) {
      return Promise.resolve(
        Response.json([this.#release(this.beta, true), this.#release(this.version, false)]),
      );
    }
    return Promise.resolve(Response.json({ message: "Not Found" }, { status: 404 }));
  };

  #release(version: string, prerelease: boolean): Record<string, unknown> {
    return {
      tag_name: `v${version}`,
      draft: false,
      prerelease,
      html_url: `https://github.com/${REPOSITORY}/releases/tag/v${version}`,
      published_at: "2026-02-27T12:00:00Z",
      body: "Notes",
    };
  }
}

interface Fixture {
  readonly family: Family;
  readonly github: FakeGitHub;
}

/** A family running RUNNING, installed by the script, its release naming REPOSITORY. */
async function scriptFamily(environment: Record<string, string> = {}): Promise<Fixture> {
  const machine = await scriptInstallMachine({ version: RUNNING, architecture: "arm64" });
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  const clock = new FakeClock();
  const github = new FakeGitHub();
  const updates = new HelperUpdateService({
    db: database.db,
    sqlite: database.sqlite,
    migrationsFolder,
    auditLog: new AuditLog({ db: database.db, familyId, clock }),
    release: machine.release,
    updateCheck: environment["UPDATE_CHECK"] !== "false",
    paths: machine.paths,
    clock,
    logger: silentLogger,
  });
  const family = await makeFamily({
    database,
    updates,
    fetch: github.fetch,
    config: loadConfig(environment),
  });
  cleanups.push(
    () => family.close(),
    async () => {
      database.sqlite.close();
    },
    () => machine.remove(),
  );
  return { family, github };
}

/**
 * A family in the container image, run from no release (its version is no release's, as
 * `0.0.0-test` now reads as a beta); UPDATE_CHECK_REPOSITORY names REPOSITORY.
 */
async function containerFamily(): Promise<Fixture> {
  const github = new FakeGitHub();
  const family = await makeFamily({
    release: "dev",
    fetch: github.fetch,
    config: loadConfig({ INSTALL_METHOD: "container", UPDATE_CHECK_REPOSITORY: REPOSITORY }),
  });
  cleanups.push(() => family.close());
  return { family, github };
}

function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

async function getOverview(family: Family, cookie?: string): Promise<InjectResponse> {
  return family.app.inject({
    method: "GET",
    url: overviewUrl,
    headers: cookie === undefined ? apiHeaders : { ...apiHeaders, cookie },
  });
}

async function checkNow(family: Family, cookie: string): Promise<InjectResponse> {
  return family.app.inject({ method: "POST", url: checkUrl, headers: { ...apiHeaders, cookie } });
}

async function getSettings(family: Family, cookie: string): Promise<InjectResponse> {
  return family.app.inject({ method: "GET", url: settingsUrl, headers: { ...apiHeaders, cookie } });
}

async function changeSettings(
  family: Family,
  cookie: string,
  includeBetas: boolean,
): Promise<InjectResponse> {
  return family.app.inject({
    method: "PUT",
    url: settingsUrl,
    headers: { ...apiHeaders, cookie },
    payload: { includeBetas },
  });
}

describe("GET /api/v1/updates", () => {
  it("answers a script install before the first check", async () => {
    const { family, github } = await scriptFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    const response = await getOverview(family, admin.cookie);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({
      installMethod: "script",
      running: { version: RUNNING, architecture: "arm64", commit: MACHINE_COMMIT, branch: null },
      repository: REPOSITORY,
      check: { enabled: true, lastCheckedAt: null, lastFailedAt: null, failure: null },
      latest: null,
      newer: false,
      older: false,
      sameTrack: false,
      availability: "available",
      run: null,
      source: "release",
      git: null,
    } satisfies UpdatesOverview);
    expect(github.requests).toBe(0);
  });

  it("answers the container image's latest release once checked", async () => {
    const { family, github } = await containerFamily();
    github.version = "0.1.0";
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    expect((await checkNow(family, admin.cookie)).statusCode).toBe(200);

    const response = await getOverview(family, admin.cookie);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({
      installMethod: "container",
      running: {
        version: "dev",
        architecture: expect.stringMatching(/^(x64|arm64)$/),
        commit: null,
        branch: null,
      },
      repository: REPOSITORY,
      check: {
        enabled: true,
        lastCheckedAt: family.clock.now().toISOString(),
        lastFailedAt: null,
        failure: null,
      },
      latest: {
        version: "0.1.0",
        url: `https://github.com/${REPOSITORY}/releases/tag/v0.1.0`,
        notes: "Notes",
        publishedAt: "2026-02-27T12:00:00.000Z",
      },
      // The build running is no release, so it is offered none.
      newer: false,
      older: false,
      sameTrack: false,
      availability: "unsupported",
      run: null,
      source: "release",
      git: null,
    } satisfies UpdatesOverview);
  });

  it("refuses a member who isn't an admin", async () => {
    const { family } = await scriptFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });

    expectProblem(await getOverview(family, parent.cookie), 403, problemTypes.forbidden);
  });

  it("refuses an anonymous caller", async () => {
    const { family } = await scriptFamily();

    expectProblem(await getOverview(family), 401, problemTypes.signInRequired);
  });
});

describe("POST /api/v1/updates/check", () => {
  it("checks and answers the overview with the latest release", async () => {
    const { family, github } = await scriptFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    const response = await checkNow(family, admin.cookie);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({
      check: { enabled: true, lastCheckedAt: family.clock.now().toISOString(), failure: null },
      latest: { version: "1.3.0" },
      newer: true,
      older: false,
      sameTrack: true,
    });
    expect(github.requests).toBe(1);
  });

  it("answers 200 with the failure when the check fails, keeping the last answer", async () => {
    const { family, github } = await scriptFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await checkNow(family, admin.cookie);
    const checkedAt = family.clock.now().toISOString();
    family.clock.advance({ minutes: 2 });
    github.failing = true;

    const response = await checkNow(family, admin.cookie);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({
      check: {
        lastCheckedAt: checkedAt,
        lastFailedAt: family.clock.now().toISOString(),
        failure: "network",
      },
      latest: { version: "1.3.0" },
    });
  });

  it("runs once a minute, and refuses the 11th in an hour", async () => {
    const { family, github } = await scriptFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    expect((await checkNow(family, admin.cookie)).statusCode).toBe(200);

    const again = await checkNow(family, admin.cookie);
    expectProblem(again, 429, problemTypes.rateLimited);
    expect(again.headers["retry-after"]).toBe("60");
    expect(github.requests).toBe(1);

    for (let count = 2; count <= 10; count += 1) {
      family.clock.advance({ minutes: 1 });
      expect((await checkNow(family, admin.cookie)).statusCode).toBe(200);
    }
    family.clock.advance({ minutes: 1 });
    const eleventh = await checkNow(family, admin.cookie);

    expectProblem(eleventh, 429, problemTypes.rateLimited);
    // The first check leaves the hour 50 minutes after this one.
    expect(eleventh.headers["retry-after"]).toBe(String(50 * 60));
    expect(github.requests).toBe(10);
  });

  it("is refused while the check is off", async () => {
    const { family, github } = await scriptFamily({ UPDATE_CHECK: "false" });
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    expectProblem(await checkNow(family, admin.cookie), 409, problemTypes.releaseCheckOff);
    expect((await getOverview(family, admin.cookie)).json()).toMatchObject({
      check: { enabled: false },
      availability: "checks-off",
    });
    expect(github.requests).toBe(0);
  });

  it("refuses a member who isn't an admin", async () => {
    const { family, github } = await scriptFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });

    expectProblem(await checkNow(family, parent.cookie), 403, problemTypes.forbidden);
    expect(github.requests).toBe(0);
  });
});

describe("GET /api/v1/updates/settings", () => {
  it("answers betas off by default", async () => {
    const { family } = await scriptFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    const response = await getSettings(family, admin.cookie);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ includeBetas: false });
  });

  it("refuses a member who isn't an admin", async () => {
    const { family } = await scriptFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });

    expectProblem(await getSettings(family, parent.cookie), 403, problemTypes.forbidden);
  });
});

describe("PUT /api/v1/updates/settings", () => {
  it("keeps the setting and checks again, offering the newest beta", async () => {
    const { family, github } = await scriptFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    const response = await changeSettings(family, admin.cookie, true);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ includeBetas: true });
    expect(github.requests).toBe(1);
    expect((await getSettings(family, admin.cookie)).json()).toEqual({ includeBetas: true });
    expect((await getOverview(family, admin.cookie)).json()).toMatchObject({
      check: { lastCheckedAt: family.clock.now().toISOString() },
      latest: { version: "1.4.0-beta.1" },
      newer: true,
      older: false,
      sameTrack: false,
    });
  });

  it("stops offering a beta at once when turned off", async () => {
    const { family, github } = await scriptFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await changeSettings(family, admin.cookie, true);
    github.failing = true;
    family.clock.advance({ minutes: 2 });

    const response = await changeSettings(family, admin.cookie, false);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ includeBetas: false });
    expect((await getOverview(family, admin.cookie)).json()).toMatchObject({
      latest: null,
      newer: false,
    });
  });

  it("keeps the setting without a check once Check now's limit is used", async () => {
    const { family, github } = await scriptFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    expect((await checkNow(family, admin.cookie)).statusCode).toBe(200);

    const response = await changeSettings(family, admin.cookie, true);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ includeBetas: true });
    expect(github.requests).toBe(1);
    // The change counts against Check now's limit too.
    family.clock.advance({ minutes: 1 });
    expect((await changeSettings(family, admin.cookie, true)).statusCode).toBe(200);
    expect(github.requests).toBe(2);
    expectProblem(await checkNow(family, admin.cookie), 429, problemTypes.rateLimited);
  });

  it("keeps the setting without a check while the check is off", async () => {
    const { family, github } = await scriptFamily({ UPDATE_CHECK: "false" });
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    const response = await changeSettings(family, admin.cookie, true);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ includeBetas: true });
    expect(github.requests).toBe(0);
  });

  it("refuses a member who isn't an admin", async () => {
    const { family, github } = await scriptFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });

    expectProblem(await changeSettings(family, parent.cookie, true), 403, problemTypes.forbidden);
    expect(github.requests).toBe(0);
  });
});

describe("git mode", () => {
  const BRANCH = "feature/maps";
  const HEAD_COMMIT = "fedcba9876543210fedcba9876543210fedcba98";
  const NEXT_COMMIT = "abcdef0123456789abcdef0123456789abcdef01";

  /** A test instance running BRANCH's MACHINE_COMMIT, whose last git check found HEAD_COMMIT. */
  async function gitFamily(runningBranch = BRANCH) {
    const machine = await scriptInstallMachine({
      version: "1.3.0-dev+0123456",
      architecture: "arm64",
      branch: runningBranch,
      gitMode: true,
    });
    const head = (commit: string, checkedAt: string) =>
      formatHead({
        commit,
        branch: BRANCH,
        version: `1.3.0-dev+${commit.slice(0, 7)}`,
        checkedAt,
        failure: null,
        branches: [BRANCH, "main"],
        returnedToMain: null,
      });
    const database = migratedDatabase();
    const familyId = ensureInstanceFamily(database.db);
    const clock = new FakeClock();
    // Checked an hour ago, so the update timer doesn't check again as the server starts.
    const checkedAt = new Date(clock.now().getTime() - 60 * 60 * 1000).toISOString();
    await writeFile(machine.paths.headFile, head(HEAD_COMMIT, checkedAt));
    const github = new FakeGitHub();
    const systemctl = new FakeSystemctl();
    systemctl.onStart.set(GIT_CHECK_UNIT, () =>
      writeFile(machine.paths.headFile, head(NEXT_COMMIT, clock.now().toISOString())),
    );
    const environment = {
      NOTHOMEALONE_UPDATE_SOURCE: "git",
      NOTHOMEALONE_UPDATE_REPOSITORY: `https://github.com/${REPOSITORY}.git`,
      NOTHOMEALONE_UPDATE_BRANCH: BRANCH,
    };
    const config = loadConfig(environment);
    const updates = new HelperUpdateService({
      db: database.db,
      sqlite: database.sqlite,
      migrationsFolder,
      auditLog: new AuditLog({ db: database.db, familyId, clock }),
      release: machine.release,
      updateCheck: true,
      updateSource: config.updateSource,
      paths: machine.paths,
      systemctl: systemctl.run,
      buildGroupId: async () => process.getgid?.() ?? 0,
      clock,
      logger: silentLogger,
      timing: { switchPollMs: 1 },
    });
    const family = await makeFamily({
      database,
      updates,
      fetch: github.fetch,
      config,
      gitCheckTiming: { pollMs: 1 },
    });
    cleanups.push(
      () => family.close(),
      async () => {
        database.sqlite.close();
      },
      () => machine.remove(),
    );
    return { family, github, systemctl, checkedAt, machine, clock };
  }

  it("answers the branch's latest commit, newer when it isn't the one running", async () => {
    const { family, github, checkedAt } = await gitFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    const response = await getOverview(family, admin.cookie);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({
      source: "git",
      git: {
        repository: `https://github.com/${REPOSITORY}.git`,
        branch: BRANCH,
        branches: [BRANCH, "main"],
        allowedBranches: "*",
        returnedToMain: null,
        latestCommit: HEAD_COMMIT,
        latestVersion: "1.3.0-dev+fedcba9",
        checkedAt,
        failure: null,
        buildWarning: null,
      },
      latest: null,
      newer: true,
    } satisfies Partial<UpdatesOverview>);
    expect(github.requests).toBe(0);
  });

  it("says the instance is back on main until main's latest commit runs", async () => {
    const returnedToMain = { branch: BRANCH, at: "2026-12-20T10:00:00.000Z" };
    const backOnMain = async (runningBranch: string) => {
      const { family, machine } = await gitFamily(runningBranch);
      await writeFile(machine.paths.selectedBranchFile, "main\n");
      await writeFile(
        machine.paths.headFile,
        formatHead({
          commit: MACHINE_COMMIT,
          branch: "main",
          version: "1.3.0-dev+0123456",
          checkedAt: family.clock.now().toISOString(),
          failure: null,
          branches: ["main"],
          returnedToMain,
        }),
      );
      const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
      return (await getOverview(family, admin.cookie)).json<UpdatesOverview>().git;
    };

    expect(await backOnMain(BRANCH)).toMatchObject({ branch: "main", returnedToMain });
    expect(await backOnMain("main")).toMatchObject({ branch: "main", returnedToMain: null });
  });

  it("starts the git check on Check now and answers what it found", async () => {
    const { family, github, systemctl } = await gitFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    const response = await checkNow(family, admin.cookie);

    expect(response.statusCode, response.body).toBe(200);
    expect(systemctl.calls).toContainEqual([
      "--no-ask-password",
      "--no-block",
      "start",
      GIT_CHECK_UNIT,
    ]);
    expect(response.json()).toMatchObject({
      source: "git",
      git: { latestCommit: NEXT_COMMIT, checkedAt: family.clock.now().toISOString() },
      newer: true,
    });
    expect(github.requests).toBe(0);
  });

  it("switches the branch and answers the overview of the branch switched to", async () => {
    const { family, systemctl, machine, clock } = await gitFamily();
    fakeSwitchUnit(
      systemctl,
      machine.paths,
      clock,
      new Map([
        ["feature/lists", { commit: NEXT_COMMIT, migrationTags: journalTags(repositoryJournal) }],
      ]),
    );
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    const response = await family.app.inject({
      method: "POST",
      url: "/api/v1/updates/branch",
      headers: { ...apiHeaders, cookie: admin.cookie },
      payload: { branch: "feature/lists" },
    });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({
      source: "git",
      git: { branch: "feature/lists", latestCommit: NEXT_COMMIT },
    });
  });
});
