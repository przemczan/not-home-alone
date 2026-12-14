import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { writeJournal, type Journal, type JournalPhase } from "./journal.ts";
import { parseStatus, PROTOCOL_FORMAT, type UpdateStatus } from "./protocol.ts";
import { recover } from "./recover.ts";
import { StatusWriter } from "./status.ts";
import { FakeSystem, SNAPSHOT } from "./test-support/fake-system.ts";
import {
  makeHelperRoot,
  NEW_VERSION,
  RUNNING_VERSION,
  type HelperRoot,
} from "./test-support/helper-root.ts";

let helper: HelperRoot;
let system: FakeSystem;

const STOP = "systemctl stop nothomealone.service";
const START = "systemctl start nothomealone.service";

beforeEach(async () => {
  helper = await makeHelperRoot();
  system = new FakeSystem(helper.paths);
});

afterEach(async () => {
  await rm(helper.root, { recursive: true, force: true });
});

function oldInstaller(): string {
  return `bash ${join(helper.paths.installFolder, RUNNING_VERSION, "installer/install.sh")} --apply-update`;
}

/** An update cut off in `phase`, with what it had recorded by then and the status it last wrote. */
async function cutOffIn(phase: JournalPhase, changes: Partial<Journal> = {}): Promise<void> {
  const release = join(helper.paths.workFolder, "release", `nothomealone-${NEW_VERSION}-linux-x64`);
  await mkdir(release, { recursive: true });
  await writeJournal(helper.paths, {
    format: PROTOCOL_FORMAT,
    phase,
    requestId: helper.requestId,
    fromVersion: RUNNING_VERSION,
    toVersion: NEW_VERSION,
    release,
    snapshot: null,
    dataTouched: false,
    ...changes,
  });
  const run = { requestId: helper.requestId, fromVersion: RUNNING_VERSION, toVersion: NEW_VERSION };
  await new StatusWriter(
    helper.paths,
    () => new Date("2026-12-13T09:00:00.000Z"),
    run,
    "2026-12-13T08:59:00.000Z",
  ).running(phase === "verified" ? "checking" : phase);
}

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
  expect(await gone(helper.paths.workFolder)).toBe(true);
}

describe("recover", () => {
  it("prints nothing to recover without a journal, and runs nothing", async () => {
    expect(await recover(system.dependencies())).toBe(0);

    expect(system.logged).toEqual(["nothing to recover"]);
    expect(system.commands).toEqual([]);
  });

  it.each(["verified", "backing-up"] as const)(
    "after a cut in %s starts the installed release and reports interrupted",
    async (phase) => {
      await cutOffIn(phase);

      expect(await recover(system.dependencies())).toBe(0);

      expect(system.commands).toEqual([START]);
      expect(await status()).toMatchObject({
        state: "failed",
        reason: "interrupted",
        startedAt: "2026-12-13T08:59:00.000Z",
      });
      await expectCleared();
    },
  );

  it("after a cut in installing rolls back without the snapshot: the new release never ran", async () => {
    await cutOffIn("installing", { snapshot: SNAPSHOT });

    expect(await recover(system.dependencies())).toBe(0);

    expect(system.commands).toEqual([STOP, oldInstaller(), START, `health ${RUNNING_VERSION}`]);
    expect(await status()).toMatchObject({
      state: "rolled-back",
      reason: "interrupted",
      snapshot: SNAPSHOT,
    });
    await expectCleared();
  });

  it.each(["restarting", "rolling-back"] as const)(
    "after a cut in %s rolls back and restores the snapshot",
    async (phase) => {
      await cutOffIn(phase, { snapshot: SNAPSHOT, dataTouched: true });

      expect(await recover(system.dependencies())).toBe(0);

      expect(system.commands).toEqual([
        STOP,
        oldInstaller(),
        `${helper.paths.wrapper} restore ${SNAPSHOT}`,
      ]);
      expect(system.phases).toEqual(["rolling-back", "rolling-back", "rolling-back"]);
      expect(await status()).toMatchObject({ state: "rolled-back", reason: "interrupted" });
      await expectCleared();
    },
  );

  it("exits 1 and leaves the service stopped when the rollback fails", async () => {
    await cutOffIn("restarting", { snapshot: SNAPSHOT, dataTouched: true });
    system.fail(`${helper.paths.wrapper} restore ${SNAPSHOT}`);

    expect(await recover(system.dependencies())).toBe(1);

    expect(system.commands.at(-1)).toBe(STOP);
    expect(await status()).toMatchObject({ state: "failed", reason: "rollback-failed" });
  });

  it("only clears the journal of an update that wrote its result before the cut", async () => {
    await cutOffIn("restarting", { snapshot: SNAPSHOT, dataTouched: true });
    const run = {
      requestId: helper.requestId,
      fromVersion: RUNNING_VERSION,
      toVersion: NEW_VERSION,
    };
    await new StatusWriter(
      helper.paths,
      () => new Date("2026-12-13T09:05:00.000Z"),
      run,
      "2026-12-13T08:59:00.000Z",
    ).finished({ state: "succeeded", reason: null, detail: null });

    expect(await recover(system.dependencies())).toBe(0);

    expect(system.commands).toEqual([]);
    expect(system.logged).toEqual([
      `nothing to recover: the update to ${NEW_VERSION} ended as succeeded`,
    ]);
    expect(await status()).toMatchObject({ state: "succeeded" });
    await expectCleared();
  });

  it("exits 1 on a journal it can't read, changing nothing", async () => {
    await writeFile(helper.paths.journalFile, "{");

    expect(await recover(system.dependencies())).toBe(1);

    expect(system.commands).toEqual([]);
    expect(await readFile(helper.paths.journalFile, "utf8")).toBe("{");
  });
});
