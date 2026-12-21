import { writeFile } from "node:fs/promises";
import {
  problemMediaType,
  problemTypes,
  type ProblemType,
  type Updates,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeFamily, type Family } from "../../../test/support/members.ts";
import { FakeClock } from "../../test-support/fake-clock.ts";
import { signedRelease } from "../../test-support/signed-release.ts";
import {
  apiHeaders,
  migratedDatabase,
  migrationsFolder,
  silentLogger,
} from "../../test-support/test-app.ts";
import {
  FakeSystemctl,
  scriptInstallMachine,
  servingRelease,
  urlOf,
  type TestMachine,
} from "../../test-support/update-machine.ts";
import { AuditLog } from "../audit/audit-log.ts";
import type { Database } from "../database/open.ts";
import { releaseChecks } from "../database/schema.ts";
import { ensureInstanceFamily } from "../family.ts";
import { HelperUpdateService } from "./update-service.ts";

const RUNNING = "1.2.0";
const NEWER = "1.3.0";
const runUrl = "/api/v1/updates/run";
const installUrl = "/api/v1/updates/install";

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

interface Fixture {
  readonly family: Family;
  /**
   * Keeps `version` as the latest release, as a good release check would; null for none. Without
   * a tag, as a check kept before the tag was.
   */
  readonly keepLatest: (version: string | null, tag?: string) => void;
  readonly machine: TestMachine;
  /** Every URL the download fetched, in order. */
  readonly fetched: string[];
  readonly systemctl: FakeSystemctl;
}

/** Keeps `version` as the family's latest release, as a good release check answer does. */
function keepLatest(
  database: Database,
  familyId: string,
  version: string | null,
  tag: string | null = null,
): void {
  const answer = {
    latestVersion: version,
    latestTag: tag,
    latestUrl:
      version === null ? null : `https://github.com/example/nothomealone/releases/tag/v${version}`,
    latestNotes: version === null ? null : "",
    latestPublishedAt: version === null ? null : new Date("2026-02-27T12:00:00.000Z"),
    checkedAt: new Date("2026-03-01T08:00:00.000Z"),
  };
  database.db
    .insert(releaseChecks)
    .values({ familyId, ...answer })
    .onConflictDoUpdate({ target: releaseChecks.familyId, set: answer })
    .run();
}

/**
 * A family whose server runs RUNNING, installed by the script on a machine of its own, with
 * NEWER kept as the latest release.
 */
async function fixture(): Promise<Fixture> {
  const machine = await scriptInstallMachine({ version: RUNNING, architecture: "x64" });
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  const clock = new FakeClock();
  const systemctl = new FakeSystemctl();
  const serving = servingRelease(signedRelease(NEWER, "x64", machine.key));
  const fetched: string[] = [];
  const updates = new HelperUpdateService({
    db: database.db,
    sqlite: database.sqlite,
    migrationsFolder,
    auditLog: new AuditLog({ db: database.db, familyId, clock }),
    release: machine.release,
    updateCheck: true,
    paths: machine.paths,
    fetch: async (input, init) => {
      fetched.push(urlOf(input));
      return serving(input, init);
    },
    systemctl: systemctl.run,
    clock,
    logger: silentLogger,
  });
  const family = await makeFamily({ database, updates });
  keepLatest(database, familyId, NEWER);
  cleanups.push(
    () => family.close(),
    async () => {
      database.sqlite.close();
    },
    () => machine.remove(),
  );
  return {
    family,
    keepLatest: (version, tag) => {
      keepLatest(database, familyId, version, tag);
    },
    machine,
    fetched,
    systemctl,
  };
}

function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

async function getRun(family: Family, cookie: string): Promise<InjectResponse> {
  return family.app.inject({ method: "GET", url: runUrl, headers: { ...apiHeaders, cookie } });
}

async function install(family: Family, cookie: string, version = NEWER): Promise<InjectResponse> {
  return family.app.inject({
    method: "POST",
    url: installUrl,
    headers: { ...apiHeaders, cookie },
    payload: { version },
  });
}

/** The update entries' types, oldest first. */
function updateAuditTypes(family: Family): string[] {
  return family.database.sqlite
    .prepare<[], { type: string }>(
      "SELECT type FROM audit_log WHERE type LIKE 'update.%' ORDER BY at, rowid",
    )
    .all()
    .map((row) => row.type);
}

describe("GET /api/v1/updates/run", () => {
  it("answers an admin before the first run", async () => {
    const { family } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    const response = await getRun(family, admin.cookie);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ availability: "available", run: null } satisfies Updates);
  });

  it("answers why updates are unavailable", async () => {
    const { family, machine } = await fixture();
    await writeFile(machine.paths.switchMarker, "");
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    expect((await getRun(family, admin.cookie)).json()).toEqual({
      availability: "switched-off",
      run: null,
    });
  });

  it("refuses a member who isn't an admin", async () => {
    const { family } = await fixture();
    const parent = await family.makeSignedInMember({ role: "parent" });

    expectProblem(await getRun(family, parent.cookie), 403, problemTypes.forbidden);
  });
});

describe("POST /api/v1/updates/install", () => {
  it("starts a run, audits it and answers 202", async () => {
    const { family, systemctl } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const started = systemctl.started();

    const response = await install(family, admin.cookie);

    expect(response.statusCode, response.body).toBe(202);
    expect(response.json()).toEqual({
      availability: "available",
      run: {
        requestId: expect.any(String),
        fromVersion: RUNNING,
        toVersion: NEWER,
        state: "running",
        step: "downloading",
        reason: null,
        startedAt: expect.any(String),
        finishedAt: null,
      },
    });
    await started;
    await vi.waitFor(async () => {
      expect((await getRun(family, admin.cookie)).json<Updates>().run?.step).toBe("checking");
    });
    const requested = family.database.sqlite
      .prepare<[], { actor_member_id: string; ip: string | null }>(
        "SELECT actor_member_id, ip FROM audit_log WHERE type = 'update.requested'",
      )
      .all();
    expect(requested).toEqual([{ actor_member_id: admin.member.id, ip: expect.any(String) }]);
  });

  it.each([
    ["the tag the check kept", "web-1.3.0_mobile-0.4.0", "web-1.3.0_mobile-0.4.0"],
    ["v<version> for a check kept before the tag was", undefined, "v1.3.0"],
  ])("downloads the release by %s", async (_name, tag, path) => {
    const { family, keepLatest: keep, fetched, systemctl } = await fixture();
    keep(NEWER, tag);
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const started = systemctl.started();

    expect((await install(family, admin.cookie)).statusCode).toBe(202);
    await started;

    expect(fetched).toHaveLength(3);
    for (const url of fetched) {
      expect(new URL(url).pathname).toMatch(new RegExp(`/releases/download/${path}/[^/]+$`));
    }
  });

  it("refuses a second run while one is active", async () => {
    const { family } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    expect((await install(family, admin.cookie)).statusCode).toBe(202);

    expectProblem(await install(family, admin.cookie), 409, problemTypes.updateInProgress);
    expect(updateAuditTypes(family)).toEqual(["update.requested"]);
  });

  it("refuses any release but the latest the check kept", async () => {
    const { family, keepLatest: keep } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    expectProblem(await install(family, admin.cookie, "1.4.0"), 409, problemTypes.updateNotLatest);
    expectProblem(await install(family, admin.cookie, "1.2.1"), 409, problemTypes.updateNotLatest);
    keep(null);
    expectProblem(await install(family, admin.cookie), 409, problemTypes.updateNotLatest);
    expect(updateAuditTypes(family)).toEqual([]);
  });

  it("refuses a beta the check kept once betas no longer count", async () => {
    const { family, keepLatest: keep } = await fixture();
    keep("1.4.0-beta.1", "v1.4.0-beta.1");
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    expectProblem(
      await install(family, admin.cookie, "1.4.0-beta.1"),
      409,
      problemTypes.updateNotLatest,
    );
    expect(updateAuditTypes(family)).toEqual([]);
  });

  it("refuses a release that isn't newer", async () => {
    const { family, keepLatest: keep } = await fixture();
    keep(RUNNING);
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    expectProblem(await install(family, admin.cookie, RUNNING), 409, problemTypes.updateNotNewer);
    expect(updateAuditTypes(family)).toEqual([]);
  });

  it("refuses while updates from Settings are switched off", async () => {
    const { family, machine } = await fixture();
    await writeFile(machine.paths.switchMarker, "");
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    expectProblem(await install(family, admin.cookie), 409, problemTypes.updatesUnavailable);
    expect(updateAuditTypes(family)).toEqual([]);
  });

  it("refuses a version that isn't X.Y.Z", async () => {
    const { family } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    expectProblem(
      await install(family, admin.cookie, "1.3.0; rm -rf /"),
      400,
      problemTypes.validationFailed,
    );
  });

  it("refuses an admin without a recent sign-in", async () => {
    const { family } = await fixture();
    const admin = await family.makeSignedInMember({
      role: "parent",
      isAdmin: true,
      recent: false,
    });

    expectProblem(await install(family, admin.cookie), 403, problemTypes.recentSignInRequired);
    expect(updateAuditTypes(family)).toEqual([]);
  });

  it("refuses a member who isn't an admin", async () => {
    const { family } = await fixture();
    const parent = await family.makeSignedInMember({ role: "parent" });

    expectProblem(await install(family, parent.cookie), 403, problemTypes.forbidden);
    expect(updateAuditTypes(family)).toEqual([]);
  });
});
