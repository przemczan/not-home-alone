import { hash } from "@node-rs/argon2";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConcurrencyLimit } from "../../../../platform/concurrency-limit.ts";
import { PasswordHashingBusy } from "../../ports/password-hasher.ts";
import {
  Argon2PasswordHasher,
  HASHING_CONCURRENCY,
  HASHING_QUEUE_TIMEOUT_MS,
  passwordHashingOptions,
} from "./argon2-password-hasher.ts";

const PASSWORD = "correct horse battery staple";

describe("Argon2PasswordHasher", () => {
  const hasher = new Argon2PasswordHasher();

  it("stores argon2id with m = 19 MiB, t = 2, p = 1, and a salt of its own each time", async () => {
    const first = await hasher.hash(PASSWORD);
    const second = await hasher.hash(PASSWORD);
    expect(first.startsWith("$argon2id$v=19$m=19456,t=2,p=1$")).toBe(true);
    expect(second).not.toBe(first);
    expect(first).not.toContain(PASSWORD);
  });

  it("verifies the right password only", async () => {
    const stored = await hasher.hash(PASSWORD);
    expect(await hasher.verify(stored, PASSWORD)).toBe(true);
    expect(await hasher.verify(stored, `${PASSWORD}!`)).toBe(false);
  });

  it("matches no password against a hash it can't read", async () => {
    expect(await hasher.verify("not a hash", PASSWORD)).toBe(false);
  });

  it("checks a dummy hash without failing", async () => {
    await expect(hasher.verifyDummy(PASSWORD)).resolves.toBeUndefined();
  });

  describe("needsRehash", () => {
    it("is false for a hash with the current parameters", async () => {
      expect(hasher.needsRehash(await hasher.hash(PASSWORD))).toBe(false);
    });

    it("is true for a hash with other parameters, another algorithm, or none it can read", async () => {
      const weaker = await hash(PASSWORD, { ...passwordHashingOptions, memoryCost: 8 * 1024 });
      expect(hasher.needsRehash(weaker)).toBe(true);
      const longerTime = await hash(PASSWORD, { ...passwordHashingOptions, timeCost: 3 });
      expect(hasher.needsRehash(longerTime)).toBe(true);
      const current = await hasher.hash(PASSWORD);
      expect(hasher.needsRehash(current.replace("$argon2id$", "$argon2i$"))).toBe(true);
      expect(hasher.needsRehash("not a hash")).toBe(true);
    });
  });
});

describe("the hashing limit", () => {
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

  it("refuses a hash that waited past the queue timeout with PasswordHashingBusy", async () => {
    const limit = new ConcurrencyLimit(
      1,
      5000,
      (retryAfterSeconds) => new PasswordHashingBusy(retryAfterSeconds),
    );
    const gate = Promise.withResolvers<void>();
    const holding = limit.run(() => gate.promise);
    const hasher = new Argon2PasswordHasher(limit);
    const hashing = hasher.hash(PASSWORD).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await hashing).toBeInstanceOf(PasswordHashingBusy);
    gate.resolve();
    await holding;
  });
});
