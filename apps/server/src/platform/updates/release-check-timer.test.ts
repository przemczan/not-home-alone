import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { silentLogger } from "../../test-support/test-app.ts";
import type { Clock } from "../clock.ts";
import { ReleaseCheckTimer } from "./release-check-timer.ts";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const START = "2026-03-01T09:00:00.000Z";

/** The fake timers' clock, so the time moves with the timers. */
const clock: Clock = { now: () => new Date() };

/** A release check that records when it ran, as the real one records its last attempt. */
class FakeCheck {
  enabled = true;
  lastAttempt: Date | null = null;
  readonly runs: string[] = [];
  /** Answers each check; it counts as an attempt once it ends. */
  run: () => Promise<void> = () => Promise.resolve();

  async check(): Promise<void> {
    this.runs.push(clock.now().toISOString());
    try {
      await this.run();
    } finally {
      this.lastAttempt = clock.now();
    }
  }

  lastAttemptAt(): Date | null {
    return this.lastAttempt;
  }
}

interface Setup {
  readonly check: FakeCheck;
  readonly timer: ReleaseCheckTimer;
}

/** A timer at START whose random numbers are `random`, not started yet; it stops when the test ends. */
function setup(lastAttempt: string | null, random: number): Setup {
  vi.useFakeTimers({ now: new Date(START) });
  const check = new FakeCheck();
  check.lastAttempt = lastAttempt === null ? null : new Date(lastAttempt);
  const timer = new ReleaseCheckTimer({
    check,
    clock,
    random: () => random,
    logger: silentLogger,
  });
  onTestFinished(() => timer.stop());
  return { check, timer };
}

function at(offsetMs: number): string {
  return new Date(new Date(START).getTime() + offsetMs).toISOString();
}

afterEach(() => {
  vi.useRealTimers();
});

describe("the release check timer", () => {
  it.each([
    [0, MINUTE_MS],
    [0.5, 3 * MINUTE_MS],
    [0.999_999, 5 * MINUTE_MS],
  ])("checks 1 to 5 minutes after start before any check (random %d)", async (random, delay) => {
    const { check, timer } = setup(null, random);
    timer.start();

    await vi.advanceTimersByTimeAsync(delay + 1);

    expect(check.runs).toHaveLength(1);
    expect(new Date(check.runs[0] ?? "").getTime()).toBeCloseTo(new Date(at(delay)).getTime(), -1);
  });

  it("checks 1 to 5 minutes after start when the last check is over 6 hours old", async () => {
    const { check, timer } = setup(at(-6 * HOUR_MS - 1), 0);
    timer.start();

    expect(timer.nextCheckAt()?.toISOString()).toBe(at(MINUTE_MS));
    await vi.advanceTimersByTimeAsync(MINUTE_MS);
    expect(check.runs).toEqual([at(MINUTE_MS)]);
  });

  it.each([
    [0, 5.5 * HOUR_MS],
    [0.5, 6 * HOUR_MS],
    [0.75, 6.25 * HOUR_MS],
  ])("checks 6 hours ± 30 minutes after a recent check (random %d)", async (random, afterLast) => {
    const last = -2 * HOUR_MS;
    const { check, timer } = setup(at(last), random);
    timer.start();

    expect(timer.nextCheckAt()?.toISOString()).toBe(at(last + afterLast));
    await vi.advanceTimersByTimeAsync(last + afterLast - 1);
    expect(check.runs).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(check.runs).toEqual([at(last + afterLast)]);
  });

  it("waits at least a minute after start when the next check is due already", async () => {
    // 6 hours ago, with -30 minutes of jitter: due 30 minutes ago.
    const { check, timer } = setup(at(-6 * HOUR_MS), 0);
    timer.start();

    expect(timer.nextCheckAt()?.toISOString()).toBe(at(MINUTE_MS));
    await vi.advanceTimersByTimeAsync(MINUTE_MS);
    expect(check.runs).toEqual([at(MINUTE_MS)]);
  });

  it("checks again 6 hours ± 30 minutes after each check, failed or not", async () => {
    const { check, timer } = setup(null, 0.25);
    let calls = 0;
    check.run = () => {
      calls += 1;
      return calls === 2 ? Promise.reject(new Error("The database is locked")) : Promise.resolve();
    };
    timer.start();

    // 2 minutes after start, then every 6 hours - 15 minutes.
    const first = 2 * MINUTE_MS;
    const interval = 5.75 * HOUR_MS;
    await vi.advanceTimersByTimeAsync(first + 3 * interval);

    expect(check.runs).toEqual([
      at(first),
      at(first + interval),
      at(first + 2 * interval),
      at(first + 3 * interval),
    ]);
    expect(timer.nextCheckAt()?.toISOString()).toBe(at(first + 4 * interval));
  });

  it("never runs while the check is off", async () => {
    const { check, timer } = setup(null, 0);
    check.enabled = false;
    timer.start();

    await vi.advanceTimersByTimeAsync(24 * HOUR_MS);

    expect(check.runs).toEqual([]);
    expect(timer.nextCheckAt()).toBeUndefined();
  });

  it("stops: no check after, and it waits for the one running", async () => {
    const { check, timer } = setup(null, 0);
    const answered = Promise.withResolvers<undefined>();
    check.run = () => answered.promise;
    timer.start();
    await vi.advanceTimersByTimeAsync(MINUTE_MS);
    expect(check.runs).toHaveLength(1);

    let stopped = false;
    const stopping = timer.stop().finally(() => {
      stopped = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toBe(false);
    answered.resolve(undefined);
    await stopping;

    expect(stopped).toBe(true);
    expect(timer.nextCheckAt()).toBeUndefined();
    await vi.advanceTimersByTimeAsync(24 * HOUR_MS);
    expect(check.runs).toHaveLength(1);
  });

  it("sets no timer before start, and a stop before start does nothing", async () => {
    const { check, timer } = setup(null, 0);

    await timer.stop();
    await vi.advanceTimersByTimeAsync(24 * HOUR_MS);

    expect(check.runs).toEqual([]);
  });
});
