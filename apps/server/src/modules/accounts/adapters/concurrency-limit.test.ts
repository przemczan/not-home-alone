import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PasswordHashingBusy } from "../ports/password-hasher.ts";
import {
  Argon2PasswordHasher,
  HASHING_CONCURRENCY,
  HASHING_QUEUE_TIMEOUT_MS,
} from "./crypto/argon2-password-hasher.ts";
import { ConcurrencyLimit } from "./concurrency-limit.ts";

/** A task that runs until the test finishes it. */
function heldTask(): { run: () => Promise<string>; finish: () => void; started: boolean } {
  const gate = Promise.withResolvers<void>();
  const task = {
    started: false,
    finish: () => {
      gate.resolve();
    },
    run: async () => {
      task.started = true;
      await gate.promise;
      return "done";
    },
  };
  return task;
}

/** What a promise settles to: its value, or the error it rejects with. */
function settled(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    (value) => value,
    (error: unknown) => error,
  );
}

describe("ConcurrencyLimit", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("hashes at most 2 passwords at once, each waiting at most 5 seconds", () => {
    expect(HASHING_CONCURRENCY).toBe(2);
    expect(HASHING_QUEUE_TIMEOUT_MS).toBe(5000);
  });

  it("runs 2 tasks at once; a third waits for a free slot", async () => {
    const limit = new ConcurrencyLimit(2, 5000);
    const [first, second, third] = [heldTask(), heldTask(), heldTask()];
    const results = [limit.run(first.run), limit.run(second.run), limit.run(third.run)];
    await vi.advanceTimersByTimeAsync(0);
    expect([first.started, second.started, third.started]).toEqual([true, true, false]);

    first.finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(third.started).toBe(true);
    second.finish();
    third.finish();
    expect(await Promise.all(results)).toEqual(["done", "done", "done"]);
  });

  it("fails a task that waited 5 seconds with busy, and keeps the slots right after", async () => {
    const limit = new ConcurrencyLimit(2, 5000);
    const [first, second, third] = [heldTask(), heldTask(), heldTask()];
    const running = [limit.run(first.run), limit.run(second.run)];
    const waiting = settled(limit.run(third.run));

    await vi.advanceTimersByTimeAsync(4999);
    expect(third.started).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const refusal = await waiting;
    expect(refusal).toBeInstanceOf(PasswordHashingBusy);
    expect(refusal).toMatchObject({ retryAfterSeconds: 5 });
    expect(third.started).toBe(false);

    first.finish();
    second.finish();
    await Promise.all(running);
    // Both slots are free again: two new tasks start at once.
    const [fourth, fifth] = [heldTask(), heldTask()];
    const again = [limit.run(fourth.run), limit.run(fifth.run)];
    await vi.advanceTimersByTimeAsync(0);
    expect([fourth.started, fifth.started]).toEqual([true, true]);
    fourth.finish();
    fifth.finish();
    await Promise.all(again);
  });

  it("frees the slot of a task that fails", async () => {
    const limit = new ConcurrencyLimit(1, 5000);
    await expect(limit.run(() => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    await expect(limit.run(() => Promise.resolve("next"))).resolves.toBe("next");
  });

  it("is the limit the argon2id hasher hashes through", async () => {
    const limit = new ConcurrencyLimit(1, 5000);
    const held = heldTask();
    const holding = limit.run(held.run);
    const hasher = new Argon2PasswordHasher(limit);
    const hashing = settled(hasher.hash("correct horse battery staple"));
    await vi.advanceTimersByTimeAsync(5000);
    expect(await hashing).toBeInstanceOf(PasswordHashingBusy);
    held.finish();
    await holding;
  });
});
