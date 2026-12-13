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
import { apiHeaders, migratedDatabase, silentLogger } from "../../test-support/test-app.ts";
import {
  FakeSystemctl,
  scriptInstallMachine,
  servingRelease,
  type TestMachine,
} from "../../test-support/update-machine.ts";
import { AuditLog } from "../audit/audit-log.ts";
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
  readonly machine: TestMachine;
  readonly systemctl: FakeSystemctl;
}

/** A family whose server runs RUNNING, installed by the script on a machine of its own. */
async function fixture(): Promise<Fixture> {
  const machine = await scriptInstallMachine({ version: RUNNING, architecture: "x64" });
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  const clock = new FakeClock();
  const systemctl = new FakeSystemctl();
  const updates = new HelperUpdateService({
    db: database.db,
    auditLog: new AuditLog({ db: database.db, familyId, clock }),
    release: machine.release,
    updateCheck: true,
    paths: machine.paths,
    fetch: servingRelease(signedRelease(NEWER, "x64", machine.key)),
    systemctl: systemctl.run,
    clock,
    logger: silentLogger,
  });
  const family = await makeFamily({ database, updates });
  cleanups.push(
    () => family.close(),
    async () => {
      database.sqlite.close();
    },
    () => machine.remove(),
  );
  return { family, machine, systemctl };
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

  it("refuses a second run while one is active", async () => {
    const { family } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    expect((await install(family, admin.cookie)).statusCode).toBe(202);

    expectProblem(await install(family, admin.cookie, "1.4.0"), 409, problemTypes.updateInProgress);
    expect(updateAuditTypes(family)).toEqual(["update.requested"]);
  });

  it("refuses a release that isn't newer", async () => {
    const { family } = await fixture();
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
