import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { silentLogger } from "../../test-support/test-app.ts";
import type { Clock } from "../clock.ts";
import type { DailyBackupResult } from "./backup-service.ts";
import { BackupBusyError, type BackupStatus } from "./backup-types.ts";
import { DailyBackupTimer } from "./daily-backup-timer.ts";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

/** The fake timers' clock, so the time moves with the timers. */
const clock: Clock = { now: () => new Date() };

interface Run {
  readonly day: string;
  readonly at: string;
}

/** A backup service that records the day of each run, as the real one does. */
class FakeBackups {
  lastDailyDay: string | undefined;
  readonly runs: Run[] = [];
  /** Answers each run; a run records its day unless it throws. */
  run: (day: string) => Promise<void> = () => Promise.resolve();

  async runDaily(day: string): Promise<DailyBackupResult> {
    this.runs.push({ day, at: clock.now().toISOString() });
    await this.run(day);
    this.lastDailyDay = day;
    return { day, snapshot: undefined, archive: undefined, failure: undefined };
  }

  status(): BackupStatus {
    return {
      lastSnapshot: undefined,
      lastArchive: undefined,
      lastDailyDay: this.lastDailyDay,
      dailyFailure: undefined,
    };
  }
}

interface Setup {
  readonly backups: FakeBackups;
  readonly timer: DailyBackupTimer;
  /** The family's time zone, which a test may change. */
  timeZone: string;
}

/** A timer at `now`, its last day `lastDailyDay`, not started yet; it stops when the test ends. */
function setup(now: string, lastDailyDay: string | undefined, timeZone = "Europe/Warsaw"): Setup {
  vi.useFakeTimers({ now: new Date(now) });
  const backups = new FakeBackups();
  backups.lastDailyDay = lastDailyDay;
  const state: { timeZone: string } = { timeZone };
  const timer = new DailyBackupTimer({
    backups,
    timeZone: () => state.timeZone,
    clock,
    logger: silentLogger,
  });
  onTestFinished(() => timer.stop());
  return Object.assign(state, { backups, timer });
}

async function advanceTo(instant: string): Promise<void> {
  await vi.advanceTimersByTimeAsync(new Date(instant).getTime() - Date.now());
}

afterEach(() => {
  vi.useRealTimers();
});

describe("the daily backup timer", () => {
  it("runs at 03:00 in the family's time zone as the clocks go forward", async () => {
    const { backups, timer } = setup("2026-03-27T12:00:00.000Z", "2026-03-27");
    timer.start();

    expect(timer.nextRunAt().toISOString()).toBe("2026-03-28T02:00:00.000Z");
    await advanceTo("2026-03-30T12:00:00.000Z");

    expect(backups.runs).toEqual([
      { day: "2026-03-28", at: "2026-03-28T02:00:00.000Z" },
      { day: "2026-03-29", at: "2026-03-29T01:00:00.000Z" },
      { day: "2026-03-30", at: "2026-03-30T01:00:00.000Z" },
    ]);
  });

  it("runs at 03:00 in the family's time zone as the clocks go back", async () => {
    const { backups, timer } = setup("2026-10-23T12:00:00.000Z", "2026-10-23");
    timer.start();

    await advanceTo("2026-10-26T12:00:00.000Z");

    expect(backups.runs).toEqual([
      { day: "2026-10-24", at: "2026-10-24T01:00:00.000Z" },
      { day: "2026-10-25", at: "2026-10-25T02:00:00.000Z" },
      { day: "2026-10-26", at: "2026-10-26T02:00:00.000Z" },
    ]);
  });

  it("catches up a missed day 5 minutes after start", async () => {
    const { backups, timer } = setup("2026-12-12T10:00:00.000Z", "2026-12-11");
    timer.start();

    expect(timer.nextRunAt().toISOString()).toBe("2026-12-12T10:05:00.000Z");
    await vi.advanceTimersByTimeAsync(5 * MINUTE_MS - 1);
    expect(backups.runs).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(backups.runs).toEqual([{ day: "2026-12-12", at: "2026-12-12T10:05:00.000Z" }]);
    expect(timer.nextRunAt().toISOString()).toBe("2026-12-13T02:00:00.000Z");
  });

  it("catches up on a server that never ran a backup", async () => {
    const { backups, timer } = setup("2026-12-12T10:00:00.000Z", undefined);
    timer.start();

    await vi.advanceTimersByTimeAsync(5 * MINUTE_MS);

    expect(backups.runs.map((run) => run.day)).toEqual(["2026-12-12"]);
  });

  it("doesn't catch up before 03:00, nor a day already done", async () => {
    const early = setup("2026-12-12T01:00:00.000Z", "2026-12-11");
    early.timer.start();
    expect(early.timer.nextRunAt().toISOString()).toBe("2026-12-12T02:00:00.000Z");
    await vi.advanceTimersByTimeAsync(HOUR_MS - 1);
    expect(early.backups.runs).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(early.backups.runs).toEqual([{ day: "2026-12-12", at: "2026-12-12T02:00:00.000Z" }]);
    await early.timer.stop();

    const done = setup("2026-12-12T10:00:00.000Z", "2026-12-12");
    done.timer.start();
    await vi.advanceTimersByTimeAsync(10 * MINUTE_MS);
    expect(done.backups.runs).toEqual([]);
    expect(done.timer.nextRunAt().toISOString()).toBe("2026-12-13T02:00:00.000Z");
  });

  it("runs once a day", async () => {
    const { backups, timer } = setup("2026-12-12T12:00:00.000Z", "2026-12-12");
    timer.start();

    await advanceTo("2026-12-15T12:00:00.000Z");

    expect(backups.runs.map((run) => run.day)).toEqual(["2026-12-13", "2026-12-14", "2026-12-15"]);
  });

  it("moves the next run when the family's time zone changes", async () => {
    const state = setup("2026-12-12T12:00:00.000Z", "2026-12-12", "UTC");
    state.timer.start();
    expect(state.timer.nextRunAt().toISOString()).toBe("2026-12-13T03:00:00.000Z");

    state.timeZone = "Asia/Tokyo";
    await advanceTo("2026-12-13T12:00:00.000Z");

    expect(state.backups.runs).toEqual([{ day: "2026-12-13", at: "2026-12-12T18:00:00.000Z" }]);
  });

  it("tries again 5 minutes after another backup held it off", async () => {
    const { backups, timer } = setup("2026-12-12T01:30:00.000Z", "2026-12-11");
    let busy = true;
    backups.run = () => (busy ? Promise.reject(new BackupBusyError()) : Promise.resolve());
    timer.start();

    await advanceTo("2026-12-12T02:00:00.000Z");
    expect(backups.runs).toHaveLength(1);
    expect(timer.nextRunAt().toISOString()).toBe("2026-12-12T02:05:00.000Z");
    busy = false;
    await advanceTo("2026-12-12T02:05:00.000Z");

    expect(backups.runs.map((run) => run.at)).toEqual([
      "2026-12-12T02:00:00.000Z",
      "2026-12-12T02:05:00.000Z",
    ]);
    expect(backups.lastDailyDay).toBe("2026-12-12");
  });

  it("tries again at the next wake after another error", async () => {
    const { backups, timer } = setup("2026-12-12T01:30:00.000Z", "2026-12-11");
    let failing = true;
    backups.run = () =>
      failing ? Promise.reject(new Error("database is locked")) : Promise.resolve();
    timer.start();

    await advanceTo("2026-12-12T02:00:00.000Z");
    failing = false;
    await advanceTo("2026-12-12T02:59:59.999Z");
    expect(backups.runs).toHaveLength(1);
    await advanceTo("2026-12-12T03:00:00.000Z");

    expect(backups.runs.map((run) => run.at)).toEqual([
      "2026-12-12T02:00:00.000Z",
      "2026-12-12T03:00:00.000Z",
    ]);
  });

  it("waits for a running backup when stopped, then sets no timer", async () => {
    const { backups, timer } = setup("2026-12-12T01:59:00.000Z", "2026-12-11");
    const running = Promise.withResolvers<void>();
    backups.run = () => running.promise;
    timer.start();
    await advanceTo("2026-12-12T02:00:00.000Z");
    expect(backups.runs).toHaveLength(1);

    const stopped = vi.fn<() => void>();
    const stopping = timer.stop().finally(stopped);
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).not.toHaveBeenCalled();
    running.resolve();
    await stopping;

    expect(backups.lastDailyDay).toBe("2026-12-12");
    expect(vi.getTimerCount()).toBe(0);
  });
});
