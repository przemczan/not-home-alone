import { access, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { apply } from "./apply.ts";
import { readJournal, writeJournal } from "./journal.ts";
import { parseStatus, type UpdateStatus } from "./protocol.ts";
import { FakeSystem, SNAPSHOT } from "./test-support/fake-system.ts";
import {
  makeHelperRoot,
  NEW_VERSION,
  RUNNING_VERSION,
  writeDownloads,
  writeRequest,
  type HelperRoot,
} from "./test-support/helper-root.ts";
import { verify } from "./verify.ts";

let helper: HelperRoot;
let system: FakeSystem;
let wrapper: string;
let newInstaller: string;
let oldInstaller: string;

beforeEach(async () => {
  helper = await makeHelperRoot();
  system = new FakeSystem(helper.paths);
  wrapper = helper.paths.wrapper;
  const release = join(helper.paths.workFolder, "release", `nothomealone-${NEW_VERSION}-linux-x64`);
  newInstaller = `bash ${join(release, "installer/install.sh")} --apply-update`;
  oldInstaller = `bash ${join(helper.paths.installFolder, RUNNING_VERSION, "installer/install.sh")} --apply-update`;
  await writeRequest(helper);
  await writeDownloads(helper);
  const staged = await verify({
    paths: helper.paths,
    now: () => new Date("2026-12-13T09:59:00.000Z"),
    serviceUser: () => Promise.resolve({ uid: process.getuid?.() ?? 0 }),
    buildUser: () => Promise.resolve({ uid: process.getuid?.() ?? 0 }),
    freeBytes: () => Promise.resolve(Number.MAX_SAFE_INTEGER),
    log: () => {},
  });
  if (staged !== 0) throw new Error("verify didn't stage the release");
});

afterEach(async () => {
  await rm(helper.root, { recursive: true, force: true });
});

async function status(): Promise<UpdateStatus> {
  return parseStatus(await readFile(helper.paths.statusFile, "utf8"));
}

async function gone(path: string): Promise<boolean> {
  return access(path).then(
    () => false,
    () => true,
  );
}

async function expectCleared(): Promise<void> {
  expect(await gone(helper.paths.journalFile)).toBe(true);
  expect(await gone(helper.paths.stagedFile)).toBe(true);
  expect(await gone(helper.paths.workFolder)).toBe(true);
}

const STOP = "systemctl stop nothomealone.service";
const START = "systemctl start nothomealone.service";

describe("apply", () => {
  it("stops, snapshots, installs, starts and checks health, each phase journaled first", async () => {
    expect(await apply(system.dependencies())).toBe(0);

    expect(system.commands).toEqual([
      STOP,
      `${wrapper} backup --pre-update`,
      newInstaller,
      START,
      `health ${NEW_VERSION}`,
    ]);
    expect(system.phases).toEqual([
      "backing-up",
      "backing-up",
      "installing",
      "restarting",
      "restarting",
    ]);
    expect(await status()).toMatchObject({
      state: "succeeded",
      step: "restarting",
      reason: null,
      snapshot: SNAPSHOT,
      startedAt: "2026-12-13T09:59:00.000Z",
      finishedAt: "2026-12-13T10:00:00.000Z",
    });
    await expectCleared();
  });

  it("on an installer failure runs the old installer and starts it, restoring nothing", async () => {
    system.fail(newInstaller);

    expect(await apply(system.dependencies())).toBe(1);

    expect(system.commands).toEqual([
      STOP,
      `${wrapper} backup --pre-update`,
      newInstaller,
      STOP,
      oldInstaller,
      START,
      `health ${RUNNING_VERSION}`,
    ]);
    expect(system.phases.slice(3)).toEqual([
      "rolling-back",
      "rolling-back",
      "rolling-back",
      "rolling-back",
    ]);
    expect(await status()).toMatchObject({
      state: "rolled-back",
      step: "rolling-back",
      reason: "install-failed",
    });
    await expectCleared();
  });

  it("on a failed health check runs the old installer, then restores the snapshot", async () => {
    system.fail(`health ${NEW_VERSION}`);

    expect(await apply(system.dependencies())).toBe(1);

    expect(system.commands).toEqual([
      STOP,
      `${wrapper} backup --pre-update`,
      newInstaller,
      START,
      `health ${NEW_VERSION}`,
      STOP,
      oldInstaller,
      `${wrapper} restore ${SNAPSHOT}`,
    ]);
    expect(await status()).toMatchObject({ state: "rolled-back", reason: "unhealthy" });
    await expectCleared();
  });

  it("on a start that fails rolls back with the snapshot too, as the new release may have run", async () => {
    system.fail(START);

    expect(await apply(system.dependencies())).toBe(1);

    expect(system.commands.slice(3)).toEqual([
      START,
      STOP,
      oldInstaller,
      `${wrapper} restore ${SNAPSHOT}`,
    ]);
    expect(await status()).toMatchObject({ state: "rolled-back", reason: "start-failed" });
  });

  it("on a failed backup starts the installed release again and installs nothing", async () => {
    system.fail(`${wrapper} backup --pre-update`);

    expect(await apply(system.dependencies())).toBe(1);

    expect(system.commands).toEqual([STOP, `${wrapper} backup --pre-update`, START]);
    expect(await status()).toMatchObject({
      state: "failed",
      step: "backing-up",
      reason: "backup-failed",
      snapshot: null,
    });
    await expectCleared();
  });

  it("refuses a backup that names no snapshot folder as backup-failed", async () => {
    system.backupPrints("done\n");

    expect(await apply(system.dependencies())).toBe(1);

    expect(system.commands).toEqual([STOP, `${wrapper} backup --pre-update`, START]);
    expect(await status()).toMatchObject({ state: "failed", reason: "backup-failed" });
  });

  it("after a failed rollback leaves the service stopped and names the commands by hand", async () => {
    system.fail(`health ${NEW_VERSION}`).fail(oldInstaller);

    expect(await apply(system.dependencies())).toBe(1);

    expect(system.commands).toEqual([
      STOP,
      `${wrapper} backup --pre-update`,
      newInstaller,
      START,
      `health ${NEW_VERSION}`,
      STOP,
      oldInstaller,
      STOP,
    ]);
    const written = await status();
    expect(written).toMatchObject({
      state: "failed",
      step: "rolling-back",
      reason: "rollback-failed",
    });
    expect(written.detail).toContain(`sudo ${oldInstaller}`);
    expect(written.detail).toContain(`sudo nothomealone restore ${SNAPSHOT}`);
    await expectCleared();
  });

  it("does nothing without a verified release", async () => {
    await rm(helper.paths.journalFile);

    expect(await apply(system.dependencies())).toBe(1);
    expect(system.commands).toEqual([]);
  });

  it("leaves a journal past verified to update-recover", async () => {
    const journal = await readJournal(helper.paths);
    if (journal === null) throw new Error("verify wrote no journal");
    await writeJournal(helper.paths, { ...journal, phase: "installing" });

    expect(await apply(system.dependencies())).toBe(1);

    expect(system.commands).toEqual([]);
    expect((await readJournal(helper.paths))?.phase).toBe("installing");
    expect(system.logged.join("\n")).toContain("update-recover");
  });
});
