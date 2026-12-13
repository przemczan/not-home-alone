import { pino } from "pino";
import { describe, expect, it } from "vitest";
import { silentLogger } from "../../../test-support/test-app.ts";
import { PUSH_QUEUE_CONCURRENCY, PUSH_QUEUE_LIMIT, PushQueue } from "./push-queue.ts";

/** A job that runs until the test finishes it, noting that it started. */
interface HeldJob {
  readonly started: boolean;
  readonly job: () => Promise<void>;
  finish(): void;
  fail(error: Error): void;
}

function heldJob(): HeldJob {
  const { promise, resolve, reject } = Promise.withResolvers<undefined>();
  const held = {
    started: false,
    job: async () => {
      held.started = true;
      return promise;
    },
    finish: () => {
      resolve(undefined);
    },
    fail: (error: Error) => {
      reject(error);
    },
  };
  return held;
}

/** Whether the promise settled already. */
async function hasSettled(promise: Promise<unknown>): Promise<boolean> {
  return Promise.race([promise.then(() => true), settle().then(() => false)]);
}

/** Lets the queue's settled jobs hand their slots on. */
async function settle(): Promise<void> {
  for (let index = 0; index < 5; index += 1) await Promise.resolve();
}

function loggedLines(): { readonly lines: unknown[]; readonly logger: pino.Logger } {
  const lines: unknown[] = [];
  const logger = pino(
    { level: "info" },
    {
      write: (line: string) => {
        const entry: unknown = JSON.parse(line);
        lines.push(entry);
      },
    },
  );
  return { lines, logger };
}

describe("PushQueue", () => {
  it("runs 4 jobs at a time by default, the next once one finishes", async () => {
    expect(PUSH_QUEUE_CONCURRENCY).toBe(4);
    const queue = new PushQueue({ logger: silentLogger });
    const jobs = Array.from({ length: 6 }, heldJob);
    for (const held of jobs) queue.add(held.job);

    expect(jobs.map((held) => held.started)).toEqual([true, true, true, true, false, false]);
    expect(queue.waiting).toBe(2);

    jobs[1]?.finish();
    await settle();
    expect(jobs.map((held) => held.started)).toEqual([true, true, true, true, true, false]);
    expect(queue.waiting).toBe(1);
  });

  it("keeps at most its limit waiting, dropping the oldest and logging it at warn", async () => {
    expect(PUSH_QUEUE_LIMIT).toBe(1000);
    const { lines, logger } = loggedLines();
    const queue = new PushQueue({ logger, concurrency: 1, limit: 2 });
    const running = heldJob();
    const oldest = heldJob();
    const middle = heldJob();
    const newest = heldJob();
    queue.add(running.job);
    queue.add(oldest.job);
    queue.add(middle.job);
    expect(lines).toEqual([]);

    queue.add(newest.job);

    expect(queue.waiting).toBe(2);
    expect(lines).toEqual([
      expect.objectContaining({ level: 40, limit: 2, msg: expect.stringContaining("dropped") }),
    ]);
    running.finish();
    await settle();
    middle.finish();
    await settle();
    expect([oldest.started, middle.started, newest.started]).toEqual([false, true, true]);
  });

  it("logs a job that throws or rejects, and goes on with the others", async () => {
    const { lines, logger } = loggedLines();
    const queue = new PushQueue({ logger, concurrency: 1 });
    const ran: string[] = [];
    queue.add(() => {
      ran.push("throws");
      throw new Error("The push broke");
    });
    queue.add(async () => {
      ran.push("rejects");
      return Promise.reject(new Error("The push service is down"));
    });
    queue.add(async () => {
      ran.push("last");
      return Promise.resolve();
    });

    await queue.idle();

    expect(ran).toEqual(["throws", "rejects", "last"]);
    expect(lines).toEqual([
      expect.objectContaining({
        level: 50,
        err: expect.objectContaining({ message: "The push broke" }),
      }),
      expect.objectContaining({
        level: 50,
        err: expect.objectContaining({ message: "The push service is down" }),
      }),
    ]);
  });

  it("settles idle() at once when empty, else once nothing waits or runs", async () => {
    const queue = new PushQueue({ logger: silentLogger, concurrency: 1 });
    await expect(queue.idle()).resolves.toBeUndefined();

    const first = heldJob();
    const second = heldJob();
    queue.add(first.job);
    queue.add(second.job);
    const idle = queue.idle();

    first.finish();
    await settle();
    expect(await hasSettled(idle)).toBe(false);
    expect(second.started).toBe(true);
    second.fail(new Error("refused"));
    expect(await hasSettled(idle)).toBe(true);
    await expect(queue.idle()).resolves.toBeUndefined();
  });
});
