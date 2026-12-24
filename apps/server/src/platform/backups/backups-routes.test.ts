import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  GIB,
  problemMediaType,
  problemTypes,
  type BackupStatus as BackupStatusAnswer,
  type ProblemType,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { auditEntries } from "../../../test/support/audit.ts";
import { makeFamily, type Family } from "../../../test/support/members.ts";
import { apiHeaders, buildTestApp } from "../../test-support/test-app.ts";
import { loadConfig } from "../config.ts";
import { backupTarget } from "../database/schema.ts";
import { dataPaths } from "../paths.ts";
import { DEFAULT_FILE_SETTINGS } from "../storage/file-settings.ts";
import type { FreeSpace } from "../storage/free-space.ts";
import { BackupLock } from "./backup-lock.ts";
import { DEFAULT_BACKUP_RETENTION } from "./backup-retention-store.ts";
import { BackupStatusStore } from "./backup-status-store.ts";

const url = "/api/v1/settings/backups";
const snapshotsUrl = "/api/v1/settings/backups/snapshots";

/** Free space a test sets, or a failure to read it. */
class FakeFreeSpace implements FreeSpace {
  bytes = 37 * GIB;
  unreadable = false;

  async availableBytes(): Promise<number> {
    if (this.unreadable) throw new Error("statfs failed");
    return this.bytes;
  }
}

interface Fixture {
  readonly family: Family;
  readonly freeSpace: FakeFreeSpace;
}

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  await Promise.all(cleanups.splice(0).map(async (cleanup) => cleanup()));
});

async function fixture(
  options: Pick<NonNullable<Parameters<typeof buildTestApp>[0]>, "config"> = {},
): Promise<Fixture> {
  const freeSpace = new FakeFreeSpace();
  const family = await makeFamily({ freeSpace, ...options });
  cleanups.push(() => family.close());
  return { family, freeSpace };
}

async function signedInAdmin(family: Family): Promise<string> {
  return (await family.makeSignedInMember({ role: "parent", isAdmin: true })).cookie;
}

function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

async function getBackups(family: Family, cookie?: string): Promise<InjectResponse> {
  return family.app.inject({
    method: "GET",
    url,
    headers: { ...apiHeaders, ...(cookie === undefined ? {} : { cookie }) },
  });
}

async function backUpNow(family: Family, cookie?: string): Promise<InjectResponse> {
  return family.app.inject({
    method: "POST",
    url: snapshotsUrl,
    headers: { ...apiHeaders, ...(cookie === undefined ? {} : { cookie }) },
  });
}

/** A folder off the server, as `backup-target` would have stored it. */
async function setTarget(family: Family): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), "nothomealone-target-"));
  cleanups.push(() => rm(folder, { recursive: true, force: true }));
  family.database.db
    .insert(backupTarget)
    .values({ id: 1, folder, device: (await stat(folder)).dev, changedAt: family.clock.now() })
    .run();
  return folder;
}

describe("GET /api/v1/settings/backups", () => {
  it("answers an admin with nothing backed up yet", async () => {
    const { family } = await fixture();
    const cookie = await signedInAdmin(family);

    const response = await getBackups(family, cookie);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({
      installMethod: "script",
      failing: null,
      lastSnapshot: null,
      nextRunAt: expect.any(String),
      snapshots: [],
      target: null,
      lastArchive: null,
      dataVolume: {
        freeBytes: 37 * GIB,
        reserveBytes: DEFAULT_FILE_SETTINGS.freeSpaceReserveBytes,
      },
    } satisfies Record<keyof BackupStatusAnswer, unknown>);
  });

  it("answers the failing day, the last results, the target and the install method", async () => {
    const { family } = await fixture({
      config: loadConfig({ INSTALL_METHOD: "container" }),
    });
    const cookie = await signedInAdmin(family);
    const folder = await setTarget(family);
    const status = new BackupStatusStore(family.database.db);
    const at = family.clock.now();
    status.recordSnapshot({ at, kind: "daily", outcome: "ok", reason: null, bytes: 1234 });
    status.recordArchive({ at, outcome: "skipped", reason: "not-mounted" });
    status.recordDailyRun("2026-03-01", "not-mounted");

    const response = await getBackups(family, cookie);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({
      installMethod: "container",
      failing: { context: "not-mounted", day: "2026-03-01" },
      lastSnapshot: {
        at: at.toISOString(),
        kind: "daily",
        outcome: "ok",
        reason: null,
        bytes: 1234,
      },
      target: { folder, freeBytes: expect.any(Number) },
      lastArchive: { at: at.toISOString(), outcome: "skipped", reason: "not-mounted" },
    });
  });

  it("lists every kept snapshot, newest first, pre-restore ones included", async () => {
    const { family } = await fixture();
    const cookie = await signedInAdmin(family);
    const { backups } = dataPaths(family.dataDir);
    // A `restore` command's snapshot, laid out as it leaves one: a database copy and its files.
    const preRestore = join(backups, "pre-restore-20260228T100000000Z");
    await mkdir(join(preRestore, "files"), { recursive: true });
    await writeFile(join(preRestore, "nothomealone.sqlite"), "12345");
    await backUpNow(family, cookie);

    const response = await getBackups(family, cookie);

    const { snapshots } = response.json<BackupStatusAnswer>();
    expect(snapshots.map((snapshot) => snapshot.kind)).toEqual(["manual", "pre-restore"]);
    expect(snapshots[1]).toEqual({
      name: "pre-restore-20260228T100000000Z",
      kind: "pre-restore",
      takenAt: "2026-02-28T10:00:00.000Z",
      path: preRestore,
      bytes: 5,
    });
  });

  it("answers null for a free space that can't be read", async () => {
    const { family, freeSpace } = await fixture();
    const cookie = await signedInAdmin(family);
    freeSpace.unreadable = true;

    const response = await getBackups(family, cookie);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json<BackupStatusAnswer>().dataVolume.freeBytes).toBeNull();
  });

  it("answers null for the free space of a target that is gone", async () => {
    const { family } = await fixture();
    const cookie = await signedInAdmin(family);
    const folder = await setTarget(family);
    await rm(folder, { recursive: true });

    const response = await getBackups(family, cookie);

    expect(response.json<BackupStatusAnswer>().target).toEqual({ folder, freeBytes: null });
  });
});

describe("POST /api/v1/settings/backups/snapshots", () => {
  it("takes a manual snapshot and answers the new status", async () => {
    const { family } = await fixture();
    const cookie = await signedInAdmin(family);

    const response = await backUpNow(family, cookie);

    expect(response.statusCode, response.body).toBe(201);
    const body = response.json<BackupStatusAnswer>();
    expect(body.snapshots).toEqual([
      expect.objectContaining({ kind: "manual", takenAt: family.clock.now().toISOString() }),
    ]);
    expect(body.lastSnapshot).toMatchObject({ kind: "manual", outcome: "ok", reason: null });
  });

  it("answers backup-busy while another backup runs", async () => {
    const { family } = await fixture();
    const cookie = await signedInAdmin(family);
    const lock = BackupLock.take({
      database: family.database,
      clock: family.clock,
      holder: "command",
      phase: "snapshot",
    });
    cleanups.push(async () => {
      lock.release();
    });

    expectProblem(await backUpNow(family, cookie), 409, problemTypes.backupBusy);
  });

  it("answers backup-failed, naming no folder, when the snapshot fails", async () => {
    const { family } = await fixture();
    const cookie = await signedInAdmin(family);
    const { backups } = dataPaths(family.dataDir);
    // A file where the backups folder should be: the snapshot can't be built.
    await rm(backups, { recursive: true });
    await writeFile(backups, "");

    const response = await backUpNow(family, cookie);

    expectProblem(response, 500, problemTypes.backupFailed);
    const { title, detail } = response.json<{ title: string; detail: string }>();
    expect(`${title} ${detail}`).not.toMatch(/\/|nothomealone-files-/);
  });
});

describe("who may see backups and back up now", () => {
  it("refuses a signed-out caller on both routes", async () => {
    const { family } = await fixture();
    expectProblem(await getBackups(family), 401, problemTypes.signInRequired);
    expectProblem(await backUpNow(family), 401, problemTypes.signInRequired);
  });

  it.each([
    ["a parent who isn't an admin", "parent"],
    ["a child", "child"],
  ] as const)("refuses %s", async (_case, role) => {
    const { family } = await fixture();
    const member = await family.makeSignedInMember({ role });
    expectProblem(await getBackups(family, member.cookie), 403, problemTypes.forbidden);
    expectProblem(await backUpNow(family, member.cookie), 403, problemTypes.forbidden);
  });
});

describe("the counts of backups kept", () => {
  const retentionUrl = "/api/v1/settings/backups/retention";
  const lowered = { dailyAndManual: 1, preUpdate: 2, preRestore: 4, archives: 14 };

  function changeRetention(
    family: Family,
    cookie: string,
    payload: Record<string, unknown>,
  ): Promise<InjectResponse> {
    return family.app.inject({
      method: "PUT",
      url: retentionUrl,
      headers: { ...apiHeaders, cookie },
      payload,
    });
  }

  function getRetention(family: Family, cookie: string): Promise<InjectResponse> {
    return family.app.inject({
      method: "GET",
      url: retentionUrl,
      headers: { ...apiHeaders, cookie },
    });
  }

  it("removes nothing when lowered, and prunes to the new count at the next backup", async () => {
    const { family } = await fixture();
    const cookie = await signedInAdmin(family);
    expect((await getRetention(family, cookie)).json()).toEqual(DEFAULT_BACKUP_RETENTION);
    for (let taken = 0; taken < 2; taken++) {
      expect((await backUpNow(family, cookie)).statusCode).toBe(201);
      family.clock.advance({ minutes: 1 });
    }

    const changed = await changeRetention(family, cookie, lowered);

    expect(changed.statusCode, changed.body).toBe(200);
    expect(changed.json()).toEqual(lowered);
    expect((await getRetention(family, cookie)).json()).toEqual(lowered);
    const before = (await getBackups(family, cookie)).json<BackupStatusAnswer>();
    expect(before.snapshots).toHaveLength(2);
    const after = (await backUpNow(family, cookie)).json<BackupStatusAnswer>();
    expect(after.snapshots).toHaveLength(1);
    expect(auditEntries(family, "settings.changed")).toEqual([
      expect.objectContaining({
        details: {
          setting: "backup-retention",
          before: DEFAULT_BACKUP_RETENTION,
          after: lowered,
        },
      }),
    ]);
  });

  it.each([0, 31, 1.5])("refuses a count of %s, changing nothing", async (dailyAndManual) => {
    const { family } = await fixture();
    const cookie = await signedInAdmin(family);

    const response = await changeRetention(family, cookie, { ...lowered, dailyAndManual });

    expectProblem(response, 400, problemTypes.validationFailed);
    expect((await getRetention(family, cookie)).json()).toEqual(DEFAULT_BACKUP_RETENTION);
  });

  it("is refused to a member who isn't an admin", async () => {
    const { family } = await fixture();
    const { cookie } = await family.makeSignedInMember({ role: "parent" });

    expectProblem(await getRetention(family, cookie), 403, problemTypes.forbidden);
    expectProblem(await changeRetention(family, cookie, lowered), 403, problemTypes.forbidden);
  });

  it("changes only with a recent sign-in", async () => {
    const { family } = await fixture();
    const cookie = await signedInAdmin(family);
    family.clock.advance({ minutes: 11 });

    expectProblem(
      await changeRetention(family, cookie, lowered),
      403,
      problemTypes.recentSignInRequired,
    );
  });
});
