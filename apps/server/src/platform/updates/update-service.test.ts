import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  BUILD_UNIT,
  formatBuilt,
  formatBuildStatus,
  formatHead,
  formatRequest,
  formatStatus,
  PROTOCOL_FORMAT,
  releaseFileNames,
  SWITCH_UNIT,
  VERIFY_UNIT,
  type HelperPaths,
  type UpdateStatus,
} from "@nothomealone/update-helper";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FakeClock } from "../../test-support/fake-clock.ts";
import {
  journalOf,
  makeSigningKey,
  releaseTarball,
  repositoryJournal,
  signedRelease,
  type TestSigningKey,
} from "../../test-support/signed-release.ts";
import { migratedDatabase, migrationsFolder, silentLogger } from "../../test-support/test-app.ts";
import { journalTags } from "../database/migration-tags.ts";
import {
  fakeSwitchUnit,
  FakeSystemctl,
  MACHINE_COMMIT,
  scriptInstallMachine,
  servingRelease,
  type MachineOptions,
} from "../../test-support/update-machine.ts";
import { AuditLog } from "../audit/audit-log.ts";
import type { AuditOrigin } from "../audit/audit-entry.ts";
import type { Database } from "../database/open.ts";
import { updateRuns } from "../database/schema.ts";
import { ensureInstanceFamily } from "../family.ts";
import { BranchMigrationsMissing } from "./branch-switch.ts";
import type { Fetch } from "./release-download.ts";
import {
  HelperUpdateService,
  NotLatest,
  NotNewer,
  SameCommit,
  UpdateInProgress,
  UpdateUnavailable,
  type UpdateServiceDependencies,
} from "./update-service.ts";

const RUNNING = "1.2.0";
const NEWER = "1.3.0";
const TAG = "web-1.3.0_mobile-0.4.0";
const architecture = "x64";
const memberId = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const origin: AuditOrigin = { ip: "192.168.1.20", userAgent: "Firefox" };

const cleanups: (() => Promise<void>)[] = [];

// In order: each service stops before the database it writes to closes.
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

interface Fixture {
  readonly paths: HelperPaths;
  /** The key the running release pins, which signs the releases it is offered. */
  readonly key: TestSigningKey;
  readonly database: Database;
  readonly clock: FakeClock;
  readonly systemctl: FakeSystemctl;
  /** A service on the fixture's machine and database; each call makes another, as a restart does. */
  service(more?: Partial<UpdateServiceDependencies>): HelperUpdateService;
  auditTypes(): string[];
}

/** A script install of RUNNING, unless `version` names another, rooted in a temporary folder. */
async function fixture(
  options: Partial<
    Pick<MachineOptions, "version" | "repository" | "scriptInstall" | "gitMode">
  > = {},
): Promise<Fixture> {
  const machine = await scriptInstallMachine({ version: RUNNING, architecture, ...options });
  cleanups.push(() => machine.remove());
  const database = migratedDatabase();
  cleanups.push(async () => {
    database.sqlite.close();
  });
  const familyId = ensureInstanceFamily(database.db);
  const clock = new FakeClock("2026-12-12T10:00:00.000Z");
  const auditLog = new AuditLog({ db: database.db, familyId, clock });
  const systemctl = new FakeSystemctl();
  const files = signedRelease(NEWER, architecture, machine.key);
  return {
    paths: machine.paths,
    key: machine.key,
    database,
    clock,
    systemctl,
    service: (more = {}) => {
      const service = new HelperUpdateService({
        db: database.db,
        sqlite: database.sqlite,
        migrationsFolder,
        auditLog,
        release: machine.release,
        updateCheck: true,
        paths: machine.paths,
        fetch: servingRelease(files),
        systemctl: systemctl.run,
        clock,
        logger: silentLogger,
        ...more,
      });
      cleanups.unshift(() => service.stop());
      return service;
    },
    auditTypes: () =>
      database.sqlite
        .prepare<[], { type: string }>("SELECT type FROM audit_log ORDER BY at, rowid")
        .all()
        .map((row) => row.type),
  };
}

/** A download that never answers until the server stops it. */
const hangingFetch: Fetch = async (_input, init) =>
  new Promise((_resolve, reject) => {
    const signal = init?.signal;
    if (signal?.aborted === true) reject(new Error("aborted"));
    signal?.addEventListener("abort", () => {
      reject(new Error("aborted"));
    });
  });

async function writeHelperStatus(
  machine: Fixture,
  status: Partial<UpdateStatus> & Pick<UpdateStatus, "requestId">,
): Promise<void> {
  const now = machine.clock.now().toISOString();
  await writeFile(
    machine.paths.statusFile,
    formatStatus({
      format: PROTOCOL_FORMAT,
      fromVersion: RUNNING,
      toVersion: NEWER,
      state: "running",
      step: "checking",
      reason: null,
      detail: null,
      snapshot: null,
      startedAt: now,
      updatedAt: now,
      finishedAt: null,
      ...status,
    }),
  );
}

/** Requests NEWER and waits until the helper is started. */
async function requestAndStart(machine: Fixture, service: HelperUpdateService) {
  const started = machine.systemctl.started();
  const run = await service.request({ version: NEWER, tag: TAG, memberId, origin });
  await started;
  // The status is read once the start's answer is handled.
  await service.status();
  return run;
}

async function filesIn(folder: string): Promise<string[]> {
  try {
    return await readdir(folder);
  } catch {
    return [];
  }
}

/** The systemctl call that starts `unit` without waiting for it. */
function startCall(unit: string): string[] {
  return ["--no-ask-password", "--no-block", "start", unit];
}

describe("HelperUpdateService.availability", () => {
  it("is available on a script install of a signed release", async () => {
    const machine = await fixture();
    expect(await machine.service().availability()).toBe("available");
  });

  it("is unsupported without REPOSITORY", async () => {
    const machine = await fixture({ repository: null });
    expect(await machine.service().availability()).toBe("unsupported");
  });

  it("is unsupported outside a script install", async () => {
    const machine = await fixture({ scriptInstall: false });
    expect(await machine.service().availability()).toBe("unsupported");
  });

  it("is checks-off under UPDATE_CHECK=false", async () => {
    const machine = await fixture();
    expect(await machine.service({ updateCheck: false }).availability()).toBe("checks-off");
  });

  it("is switched-off while the marker exists", async () => {
    const machine = await fixture();
    await writeFile(machine.paths.switchMarker, "");
    expect(await machine.service().availability()).toBe("switched-off");
  });
});

describe("HelperUpdateService.request", () => {
  it("downloads the release, writes the request and starts verify", async () => {
    const machine = await fixture();
    const service = machine.service();

    const run = await requestAndStart(machine, service);

    expect(run).toEqual({
      requestId: expect.any(String),
      fromVersion: RUNNING,
      toVersion: NEWER,
      state: "running",
      step: "downloading",
      reason: null,
      startedAt: machine.clock.now(),
      finishedAt: null,
    });
    const names = releaseFileNames(NEWER, architecture);
    expect((await filesIn(machine.paths.downloadsFolder)).toSorted()).toEqual(
      [names.sums, names.signatures, names.tarball].toSorted(),
    );
    expect((await stat(machine.paths.downloadsFolder)).mode & 0o777).toBe(0o700);
    for (const name of Object.values(names)) {
      expect((await stat(join(machine.paths.downloadsFolder, name))).mode & 0o777).toBe(0o600);
    }
    const requestFile = join(machine.paths.requestFolder, machine.paths.requestFileName);
    expect(await readFile(requestFile, "utf8")).toBe(
      formatRequest({ format: PROTOCOL_FORMAT, requestId: run.requestId, version: NEWER }),
    );
    expect((await stat(requestFile)).mode & 0o777).toBe(0o600);
    expect((await stat(machine.paths.requestFolder)).mode & 0o777).toBe(0o700);
    expect(await filesIn(machine.paths.requestFolder)).toEqual([machine.paths.requestFileName]);
    expect(machine.systemctl.calls).toContainEqual([
      "--no-ask-password",
      "--no-block",
      "start",
      "nothomealone-update.service",
    ]);
    expect(await service.status()).toMatchObject({ state: "running", step: "checking" });
    expect(machine.auditTypes()).toEqual(["update.requested"]);
    const [entry] = machine.database.sqlite
      .prepare<[], { actor_member_id: string; ip: string; details: string }>(
        "SELECT actor_member_id, ip, details FROM audit_log",
      )
      .all();
    expect(entry).toEqual({
      actor_member_id: memberId,
      ip: origin.ip,
      details: JSON.stringify({ fromVersion: RUNNING, toVersion: NEWER }),
    });
  });

  it.each([
    ["unsupported", { repository: null }, {}],
    ["checks-off", {}, { updateCheck: false }],
  ] as const)("refuses when updates are %s", async (availability, machineOptions, more) => {
    const machine = await fixture(machineOptions);
    const service = machine.service(more);

    const refused = service.request({ version: NEWER, tag: TAG, memberId, origin });

    await expect(refused).rejects.toThrow(UpdateUnavailable);
    await expect(refused).rejects.toMatchObject({ availability });
    expect(machine.auditTypes()).toEqual([]);
  });

  it("refuses while updates are switched off", async () => {
    const machine = await fixture();
    await writeFile(machine.paths.switchMarker, "");

    await expect(
      machine.service().request({ version: NEWER, tag: TAG, memberId, origin }),
    ).rejects.toThrow(UpdateUnavailable);
    expect(machine.systemctl.calls).toEqual([]);
  });

  it.each([RUNNING, "1.1.9", "1.2"])("refuses %s as not newer", async (version) => {
    const machine = await fixture();

    await expect(
      machine.service().request({ version, tag: `v${version}`, memberId, origin }),
    ).rejects.toThrow(NotNewer);
    expect(machine.auditTypes()).toEqual([]);
  });

  it("refuses a second run while one is active", async () => {
    const machine = await fixture();
    const service = machine.service({ fetch: hangingFetch });
    await service.request({ version: NEWER, tag: TAG, memberId, origin });

    await expect(
      service.request({ version: "1.4.0", tag: "v1.4.0", memberId, origin }),
    ).rejects.toThrow(UpdateInProgress);
    expect(machine.auditTypes()).toEqual(["update.requested"]);
  });

  it("lets only one of two requests made at once through", async () => {
    const machine = await fixture();
    const service = machine.service({ fetch: hangingFetch });

    const results = await Promise.allSettled([
      service.request({ version: NEWER, tag: TAG, memberId, origin }),
      service.request({ version: "1.4.0", tag: "v1.4.0", memberId, origin }),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const refused = results.find((result) => result.status === "rejected");
    expect(refused?.reason).toBeInstanceOf(UpdateInProgress);
    expect(machine.database.db.select().from(updateRuns).all()).toHaveLength(1);
    expect(machine.auditTypes()).toEqual(["update.requested"]);
  });

  it("fails a download that doesn't verify, audits it and never starts the helper", async () => {
    const machine = await fixture();
    const files = new Map(signedRelease(NEWER, architecture, makeSigningKey()));
    const service = machine.service({ fetch: servingRelease(files) });

    await service.request({ version: NEWER, tag: TAG, memberId, origin });

    await vi.waitFor(async () => {
      expect(await service.status()).toMatchObject({ state: "failed", reason: "bad-signature" });
    });
    expect(machine.auditTypes()).toEqual(["update.requested", "update.finished"]);
    expect(machine.systemctl.calls.filter((call) => call.includes("start"))).toEqual([]);
    expect(await filesIn(machine.paths.downloadsFolder)).toEqual([]);
  });

  it("fails as migrations-missing when the new release lacks one of the database's migrations", async () => {
    const machine = await fixture();
    const tags = journalTags(repositoryJournal);
    // As a beta's branch was merged: its last migration renumbered in the new release.
    const renumbered = journalOf([...tags.slice(0, -1), `9999_${tags.at(-1)}`]);
    const files = signedRelease(
      NEWER,
      architecture,
      machine.key,
      releaseTarball(NEWER, architecture, renumbered),
    );
    const service = machine.service({ fetch: servingRelease(files) });

    await service.request({ version: NEWER, tag: TAG, memberId, origin });

    await vi.waitFor(async () => {
      expect(await service.status()).toMatchObject({
        state: "failed",
        reason: "migrations-missing",
      });
    });
    expect(machine.systemctl.calls.filter((call) => call.includes("start"))).toEqual([]);
    expect(await filesIn(machine.paths.requestFolder)).toEqual([]);
    expect(await filesIn(machine.paths.downloadsFolder)).toEqual([]);
  });

  it("fails as rollback-unsafe, before downloading, when this release lacks one of the database's migrations", async () => {
    const machine = await fixture();
    machine.database.sqlite
      .prepare("INSERT INTO schema_migrations (tag, applied_at) VALUES (?, ?)")
      .run("9999_from_a_beta", 0);
    const fetch = vi.fn<Fetch>(hangingFetch);
    const service = machine.service({ fetch });

    await service.request({ version: NEWER, tag: TAG, memberId, origin });

    await vi.waitFor(async () => {
      expect(await service.status()).toMatchObject({ state: "failed", reason: "rollback-unsafe" });
    });
    expect(fetch).not.toHaveBeenCalled();
    expect(machine.systemctl.calls.filter((call) => call.includes("start"))).toEqual([]);
    expect(await filesIn(machine.paths.requestFolder)).toEqual([]);
  });

  it("fails as start-failed when systemctl can't start verify", async () => {
    const machine = await fixture();
    machine.systemctl.startExitCode = 4;
    const service = machine.service();

    await requestAndStart(machine, service);

    await vi.waitFor(async () => {
      expect(await service.status()).toMatchObject({ state: "failed", reason: "start-failed" });
    });
    expect(await filesIn(machine.paths.requestFolder)).toEqual([]);
    expect(await filesIn(machine.paths.downloadsFolder)).toEqual([]);
  });
});

describe("HelperUpdateService.status", () => {
  it("is null before the first run", async () => {
    const machine = await fixture();
    expect(await machine.service().status()).toBeNull();
  });

  it("follows the helper's status and audits the result once", async () => {
    const machine = await fixture();
    const service = machine.service();
    const { requestId } = await requestAndStart(machine, service);

    await writeHelperStatus(machine, { requestId, step: "installing" });
    expect(await service.status()).toMatchObject({ state: "running", step: "installing" });

    machine.clock.advance({ minutes: 3 });
    await writeHelperStatus(machine, {
      requestId,
      state: "succeeded",
      step: "restarting",
      finishedAt: machine.clock.now().toISOString(),
    });
    expect(await service.status()).toMatchObject({
      state: "succeeded",
      step: "restarting",
      reason: null,
      finishedAt: machine.clock.now(),
    });
    await service.status();
    // The new release's server reads the same database and status.
    await machine.service().status();

    expect(machine.auditTypes()).toEqual(["update.requested", "update.finished"]);
    const finished = machine.database.sqlite
      .prepare<[], { outcome: string; details: string }>(
        "SELECT outcome, details FROM audit_log WHERE type = 'update.finished'",
      )
      .get();
    expect(finished).toEqual({
      outcome: "succeeded",
      details: JSON.stringify({
        fromVersion: RUNNING,
        toVersion: NEWER,
        result: "succeeded",
        reason: null,
      }),
    });
    expect(await filesIn(machine.paths.downloadsFolder)).toEqual([]);
    expect(await filesIn(machine.paths.requestFolder)).toEqual([]);
  });

  it("audits a rollback's result from the database the rollback restored", async () => {
    const machine = await fixture();
    const startedAt = machine.clock.now();
    // As the pre-update snapshot holds it: the run handed to the helper, its result unknown.
    machine.database.db
      .insert(updateRuns)
      .values({
        requestId: "6a1f8c2e-4b3d-4e5f-8a9b-0c1d2e3f4a5b",
        requestedByMemberId: memberId,
        fromVersion: RUNNING,
        toVersion: NEWER,
        state: "running",
        step: "checking",
        reason: null,
        startedAt,
        updatedAt: startedAt,
        finishedAt: null,
      })
      .run();
    machine.clock.advance({ minutes: 5 });
    await writeHelperStatus(machine, {
      requestId: "6a1f8c2e-4b3d-4e5f-8a9b-0c1d2e3f4a5b",
      state: "rolled-back",
      step: "rolling-back",
      reason: "unhealthy",
      finishedAt: machine.clock.now().toISOString(),
    });

    const service = machine.service();
    service.start();
    expect(await service.status()).toMatchObject({ state: "rolled-back", reason: "unhealthy" });

    expect(machine.auditTypes()).toEqual(["update.finished"]);
  });

  it("calls a quiet run interrupted once neither helper unit runs", async () => {
    const machine = await fixture();
    const service = machine.service();
    const { requestId } = await requestAndStart(machine, service);
    await writeHelperStatus(machine, { requestId, step: "backing-up" });
    machine.clock.advance({ ms: 61_000 });

    machine.systemctl.unitStates = "inactive\nactivating\n";
    expect(await service.status()).toMatchObject({ state: "running", step: "backing-up" });

    machine.systemctl.unitStates = "inactive\ninactive\n";
    expect(await service.status()).toMatchObject({
      state: "interrupted",
      step: "backing-up",
      reason: "interrupted",
    });
    expect(machine.systemctl.calls).toContainEqual([
      "is-active",
      "nothomealone-update.service",
      "nothomealone-update-apply.service",
    ]);
    // It waits for update-recover: not audited yet, and a new request may go ahead.
    expect(machine.auditTypes()).toEqual(["update.requested"]);
  });

  it("keeps a quiet run running while systemctl can't tell whether the helper runs", async () => {
    const machine = await fixture();
    const service = machine.service();
    const { requestId } = await requestAndStart(machine, service);
    // systemctl timed out or systemd didn't answer: nothing on stdout.
    machine.systemctl.unitStates = "";
    machine.clock.advance({ ms: 61_000 });

    // The helper hasn't written a status yet, and may still be about to.
    expect(await service.status()).toMatchObject({ state: "running", step: "checking" });
    await writeHelperStatus(machine, { requestId, step: "backing-up" });
    machine.clock.advance({ ms: 61_000 });
    expect(await service.status()).toMatchObject({ state: "running", step: "backing-up" });

    expect(machine.auditTypes()).toEqual(["update.requested"]);
    expect(await filesIn(machine.paths.requestFolder)).toEqual([machine.paths.requestFileName]);
    expect(await filesIn(machine.paths.downloadsFolder)).toHaveLength(3);
  });

  it("never takes a previous run's status for the new run's", async () => {
    const machine = await fixture();
    await writeHelperStatus(machine, {
      requestId: "6a1f8c2e-4b3d-4e5f-8a9b-0c1d2e3f4a5b",
      state: "failed",
      reason: "bad-signature",
      finishedAt: machine.clock.now().toISOString(),
    });
    const service = machine.service();

    await requestAndStart(machine, service);

    expect(await service.status()).toMatchObject({
      state: "running",
      step: "checking",
      reason: null,
    });
    expect(machine.auditTypes()).toEqual(["update.requested"]);
  });

  it("audits a run a restarted server follows on its timer alone", async () => {
    const machine = await fixture();
    const before = machine.service();
    const { requestId } = await requestAndStart(machine, before);
    await writeHelperStatus(machine, { requestId, step: "restarting" });
    machine.systemctl.unitStates = "inactive\nactive\n";
    // apply stops the server and starts the new release's.
    await before.stop();
    const after = machine.service({ timing: { reconcileEveryMs: 10 } });
    after.start();
    expect(await after.status()).toMatchObject({ state: "running", step: "restarting" });

    await writeHelperStatus(machine, {
      requestId,
      state: "succeeded",
      step: "restarting",
      finishedAt: machine.clock.now().toISOString(),
    });

    await vi.waitFor(() => {
      expect(machine.auditTypes()).toEqual(["update.requested", "update.finished"]);
    });
  });

  it("reconciles nothing more once stopped", async () => {
    const machine = await fixture();
    const service = machine.service({ timing: { reconcileEveryMs: 10 } });
    const { requestId } = await requestAndStart(machine, service);

    await service.stop();
    await writeHelperStatus(machine, {
      requestId,
      state: "succeeded",
      step: "restarting",
      finishedAt: machine.clock.now().toISOString(),
    });
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(machine.auditTypes()).toEqual(["update.requested"]);
  });

  it("leaves the machine's files alone outside a script install", async () => {
    const machine = await fixture({ scriptInstall: false });
    await mkdir(machine.paths.downloadsFolder, { recursive: true });
    await writeFile(join(machine.paths.downloadsFolder, "SHA256SUMS"), "");
    await mkdir(machine.paths.requestFolder, { recursive: true });
    await writeFile(join(machine.paths.requestFolder, machine.paths.requestFileName), "");
    const service = machine.service();

    service.start();

    expect(await service.status()).toBeNull();
    expect(await filesIn(machine.paths.downloadsFolder)).toEqual(["SHA256SUMS"]);
    expect(await filesIn(machine.paths.requestFolder)).toEqual([machine.paths.requestFileName]);
  });

  it("audits an interrupted run once a new run is asked for", async () => {
    const machine = await fixture();
    const service = machine.service();
    const { requestId } = await requestAndStart(machine, service);
    await writeHelperStatus(machine, { requestId, step: "checking" });
    machine.clock.advance({ ms: 61_000 });
    expect(await service.status()).toMatchObject({ state: "interrupted" });

    await requestAndStart(machine, service);

    expect(machine.auditTypes()).toEqual([
      "update.requested",
      "update.finished",
      "update.requested",
    ]);
  });

  it("fails a run cut off mid-download by a restart", async () => {
    const machine = await fixture();
    const stopped = machine.service({ fetch: hangingFetch });
    await stopped.request({ version: NEWER, tag: TAG, memberId, origin });
    // The process dies: nothing more of it runs, and a new server starts on the same database.
    machine.database.db
      .update(updateRuns)
      .set({ state: "running", step: "downloading", finishedAt: null })
      .run();

    const restarted = machine.service();
    restarted.start();

    expect(await restarted.status()).toMatchObject({ state: "failed", reason: "interrupted" });
    expect(machine.auditTypes()).toEqual(["update.requested", "update.finished"]);
  });

  it("fails a download stopped with the server", async () => {
    const machine = await fixture();
    const service = machine.service({ fetch: hangingFetch });
    await service.request({ version: NEWER, tag: TAG, memberId, origin });

    await service.stop();

    expect(await service.status()).toMatchObject({
      state: "failed",
      step: "downloading",
      reason: "interrupted",
    });
    expect(machine.auditTypes()).toEqual(["update.requested", "update.finished"]);
  });
});

describe("HelperUpdateService in git mode", () => {
  const BRANCH = "feature/maps";
  const HEAD_COMMIT = "fedcba9876543210fedcba9876543210fedcba98";
  const DEV_RUNNING = "1.3.0-dev+0123456";
  const DEV_HEAD = "1.3.0-dev+fedcba9";
  const updateSource = {
    kind: "git",
    repository: "https://github.com/family-apps/nothomealone.git",
    branch: BRANCH,
    allowedBranches: "feature/*",
  } as const;

  interface GitFixture extends Fixture {
    /** Has the build unit, once started, end in `phase`, writing built.json of `builtCommit`. */
    buildEnds(options: { phase: "built" | "failed"; builtCommit?: string; journal?: string }): void;
  }

  /** A git-mode machine running DEV_RUNNING, whose git check found DEV_HEAD on BRANCH. */
  async function gitFixture(): Promise<GitFixture> {
    const machine = await fixture({ version: DEV_RUNNING, gitMode: true });
    const { paths, clock } = machine;
    await writeFile(
      paths.headFile,
      formatHead({
        commit: HEAD_COMMIT,
        branch: BRANCH,
        version: DEV_HEAD,
        checkedAt: clock.now().toISOString(),
        failure: null,
        branches: [BRANCH, "main"],
        returnedToMain: null,
      }),
    );
    return {
      ...machine,
      service: (more = {}) =>
        machine.service({
          updateSource,
          timing: { buildPollMs: 5, switchPollMs: 1 },
          buildGroupId: async () => process.getgid?.() ?? 0,
          ...more,
        }),
      buildEnds: ({ phase, builtCommit = HEAD_COMMIT, journal }) => {
        machine.systemctl.onStart.set(BUILD_UNIT, async () => {
          const { tarball } = releaseFileNames(DEV_HEAD, architecture);
          if (phase === "built") {
            await writeFile(
              join(paths.buildOutFolder, tarball),
              releaseTarball(DEV_HEAD, architecture, journal),
            );
            await writeFile(
              join(paths.buildOutFolder, paths.builtFileName),
              formatBuilt({
                commit: builtCommit,
                branch: BRANCH,
                version: DEV_HEAD,
                tarball,
                sha256: "0".repeat(64),
              }),
            );
          }
          await writeFile(
            paths.buildStatusFile,
            formatBuildStatus({
              commit: HEAD_COMMIT,
              version: DEV_HEAD,
              phase,
              logTail: phase === "failed" ? "pnpm build: exit 1" : "",
              warnings: [],
              updatedAt: clock.now().toISOString(),
            }),
          );
        });
      },
    };
  }

  it("builds the branch's latest commit, checks its migrations and starts verify", async () => {
    const machine = await gitFixture();
    machine.buildEnds({ phase: "built" });
    const service = machine.service();
    const verifyStarted = machine.systemctl.started();

    const run = await service.request({ version: DEV_HEAD, tag: null, memberId, origin });
    await verifyStarted;

    expect(run).toMatchObject({ fromVersion: DEV_RUNNING, toVersion: DEV_HEAD, step: "building" });
    const starts = machine.systemctl.calls.filter((call) => call.includes("start"));
    expect(starts).toEqual([startCall(BUILD_UNIT), startCall(VERIFY_UNIT)]);
    const requestFile = join(machine.paths.requestFolder, machine.paths.requestFileName);
    expect(await readFile(requestFile, "utf8")).toBe(
      formatRequest({ format: PROTOCOL_FORMAT, requestId: run.requestId, version: DEV_HEAD }),
    );
    expect(await service.status()).toMatchObject({ state: "running", step: "checking" });
  });

  it("refuses a version that isn't the latest commit's, and the commit running", async () => {
    const machine = await gitFixture();
    const service = machine.service();

    await expect(
      service.request({ version: "1.3.0-dev+1111111", tag: null, memberId, origin }),
    ).rejects.toThrow(NotLatest);

    await writeFile(
      machine.paths.headFile,
      formatHead({
        commit: MACHINE_COMMIT,
        branch: BRANCH,
        version: DEV_RUNNING,
        checkedAt: machine.clock.now().toISOString(),
        failure: null,
        branches: [BRANCH, "main"],
        returnedToMain: null,
      }),
    );
    await expect(
      service.request({ version: DEV_RUNNING, tag: null, memberId, origin }),
    ).rejects.toThrow(SameCommit);
    expect(machine.auditTypes()).toEqual([]);
    expect(machine.systemctl.calls).toEqual([]);
  });

  it.each([
    ["the build fails", { phase: "failed" } as const],
    ["built.json is of another commit", { phase: "built", builtCommit: MACHINE_COMMIT } as const],
  ])("fails as build-failed when %s", async (_case, ending) => {
    const machine = await gitFixture();
    machine.buildEnds(ending);
    const service = machine.service();

    await service.request({ version: DEV_HEAD, tag: null, memberId, origin });

    await vi.waitFor(async () => {
      expect(await service.status()).toMatchObject({ state: "failed", reason: "build-failed" });
    });
    expect(machine.systemctl.calls).not.toContainEqual(startCall(VERIFY_UNIT));
    expect(await filesIn(machine.paths.requestFolder)).toEqual([]);
    expect(machine.auditTypes()).toEqual(["update.requested", "update.finished"]);
  });

  it("fails as migrations-missing when the built tarball lacks one of the database's migrations", async () => {
    const machine = await gitFixture();
    const tags = journalTags(repositoryJournal);
    machine.buildEnds({
      phase: "built",
      journal: journalOf([...tags.slice(0, -1), `9999_${tags.at(-1)}`]),
    });
    const service = machine.service();

    await service.request({ version: DEV_HEAD, tag: null, memberId, origin });

    await vi.waitFor(async () => {
      expect(await service.status()).toMatchObject({
        state: "failed",
        reason: "migrations-missing",
      });
    });
    expect(machine.systemctl.calls).not.toContainEqual(startCall(VERIFY_UNIT));
    expect(await filesIn(machine.paths.requestFolder)).toEqual([]);
  });

  describe("switching the branch", () => {
    const NEW_BRANCH = "feature/lists";
    const NEW_COMMIT = "abcdef0123456789abcdef0123456789abcdef01";
    const tags = journalTags(repositoryJournal);
    /** A journal that lacks the database's last migration. */
    const behind = tags.slice(0, -1);

    it("chooses a branch whose journal lists every migration the database ran", async () => {
      const machine = await gitFixture();
      fakeSwitchUnit(
        machine.systemctl,
        machine.paths,
        machine.clock,
        new Map([[NEW_BRANCH, { commit: NEW_COMMIT, migrationTags: [...tags, "9999_next"] }]]),
      );
      const service = machine.service();

      await service.switchBranch({ branch: NEW_BRANCH, memberId, origin });

      const starts = machine.systemctl.calls.filter((call) => call.includes("start"));
      expect(starts).toEqual([startCall(SWITCH_UNIT), startCall(SWITCH_UNIT)]);
      const record = JSON.parse(await readFile(machine.paths.branchSwitchFile, "utf8"));
      expect(record).toMatchObject({ step: "choose", branch: NEW_BRANCH, commit: NEW_COMMIT });
      expect(await readFile(machine.paths.selectedBranchFile, "utf8")).toBe(`${NEW_BRANCH}\n`);
      const folder = await stat(machine.paths.branchSwitchRequestFolder);
      expect(folder.mode & 0o7777).toBe(0o750);
      expect(await filesIn(machine.paths.branchSwitchRequestFolder)).toEqual([]);
      const audit = machine.database.sqlite
        .prepare<[], { type: string; details: string }>("SELECT type, details FROM audit_log")
        .all();
      expect(audit).toEqual([
        {
          type: "update.branch-switched",
          details: JSON.stringify({ fromBranch: BRANCH, toBranch: NEW_BRANCH }),
        },
      ]);
    });

    it.each([
      ["a branch", NEW_BRANCH],
      ["main", "main"],
    ])("refuses %s that lacks a migration the database ran", async (_case, branch) => {
      const machine = await gitFixture();
      fakeSwitchUnit(
        machine.systemctl,
        machine.paths,
        machine.clock,
        new Map([[branch, { commit: NEW_COMMIT, migrationTags: behind }]]),
      );
      const service = machine.service();

      const refusal = service.switchBranch({ branch, memberId, origin });

      await expect(refusal).rejects.toThrow(BranchMigrationsMissing);
      await expect(refusal).rejects.toMatchObject({ branch, tags: [tags.at(-1)] });
      const starts = machine.systemctl.calls.filter((call) => call.includes("start"));
      expect(starts).toEqual([startCall(SWITCH_UNIT)]);
      await expect(stat(machine.paths.selectedBranchFile)).rejects.toThrow(/ENOENT/);
      expect(machine.auditTypes()).toEqual([]);
    });
  });
});
