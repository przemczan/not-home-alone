import { describe, expect, it } from "vitest";
import type { NewAuditEntry } from "../../../platform/audit/audit-entry.ts";
import { FakeClock } from "../../../test-support/fake-clock.ts";
import { SignInThrottled } from "../domain/errors.ts";
import type { AuditRecorder } from "../ports/audit-recorder.ts";
import { SignInAttempts, type SignInAttempt } from "./sign-in-attempts.ts";
import { SignInThrottle, type SignInAttemptKeys } from "./sign-in-throttle.ts";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

const keys: SignInAttemptKeys = { account: "ana", address: "203.0.113.7" };

function setup(
  addressRules = [
    { limit: 1000, windowMs: MINUTE_MS },
    { limit: 10_000, windowMs: HOUR_MS },
  ],
) {
  const clock = new FakeClock();
  const throttle = new SignInThrottle({ clock, addressRules: () => addressRules });
  return { clock, throttle };
}

function failTimes(throttle: SignInThrottle, count: number, from: SignInAttemptKeys = keys): void {
  for (let i = 0; i < count; i += 1) throttle.failed(from);
}

describe("SignInThrottle: delay per account and address", () => {
  it("lets the first 5 failures through with no delay", () => {
    const { throttle } = setup();
    for (let i = 0; i < 5; i += 1) {
      expect(throttle.check(keys)).toBeNull();
      throttle.failed(keys);
    }
  });

  it("refuses the next try until the last failure + 1 s, then 2 s, 4 s, capped at 60 s", () => {
    const { clock, throttle } = setup();
    failTimes(throttle, 5);
    const expectedMs = [1000, 2000, 4000, 8000, 16_000, 32_000, 60_000, 60_000];

    for (const wait of expectedMs) {
      expect(throttle.check(keys)).toMatchObject({
        limit: "account-and-address",
        retryAfterMs: wait,
      });
      clock.advance({ ms: wait - 1 });
      expect(throttle.check(keys)).toMatchObject({ retryAfterMs: 1 });
      clock.advance({ ms: 1 });
      expect(throttle.check(keys)).toBeNull();
      throttle.failed(keys);
    }
  });

  it("counts down from the last failure, not from now", () => {
    const { clock, throttle } = setup();
    failTimes(throttle, 5);
    clock.advance({ ms: 400 });
    expect(throttle.check(keys)?.retryAfterMs).toBe(600);
  });

  it("keeps each account and address pair apart", () => {
    const { throttle } = setup();
    failTimes(throttle, 5);

    expect(throttle.check(keys)).not.toBeNull();
    expect(throttle.check({ account: "ben", address: keys.address })).toBeNull();
    expect(throttle.check({ account: "ana", address: "198.51.100.1" })).toBeNull();
  });

  it("forgets failures older than an hour", () => {
    const { clock, throttle } = setup();
    failTimes(throttle, 5);
    clock.advance({ ms: HOUR_MS - 1 });
    // The delay is long over, but the failures still count: one more starts a longer delay.
    throttle.failed(keys);
    expect(throttle.check(keys)?.retryAfterMs).toBe(2000);

    clock.advance({ ms: HOUR_MS });
    expect(throttle.check(keys)).toBeNull();
    // Counted afresh: four more failures are under the delay threshold.
    failTimes(throttle, 4);
    expect(throttle.check(keys)).toBeNull();
  });

  it("is cleared by a success, for the account and address", () => {
    const { throttle } = setup();
    failTimes(throttle, 7);
    expect(throttle.check(keys)).not.toBeNull();

    throttle.succeeded(keys);

    expect(throttle.check(keys)).toBeNull();
  });
});

function addresses(n: number): SignInAttemptKeys {
  return { account: "ana", address: `10.0.0.${n}` };
}

describe("SignInThrottle: account lock", () => {
  it("locks the account for 15 minutes at 20 failures in an hour from any addresses", () => {
    const { clock, throttle } = setup();
    for (let i = 0; i < 19; i += 1) {
      expect(throttle.failed(addresses(i))).toBeNull();
    }
    const lockedUntil = throttle.failed(addresses(19));

    expect(lockedUntil).toEqual(new Date(clock.now().getTime() + 15 * MINUTE_MS));
    // Even a clean address, and the same account, are refused.
    expect(throttle.check(addresses(100))).toMatchObject({
      limit: "account-locked",
      retryAfterMs: 15 * MINUTE_MS,
    });
    expect(throttle.check({ account: "ben", address: "10.0.0.1" })).toBeNull();
  });

  it("unlocks after 15 minutes, with the count started again", () => {
    const { clock, throttle } = setup();
    for (let i = 0; i < 20; i += 1) throttle.failed(addresses(i));
    clock.advance({ ms: 15 * MINUTE_MS - 1 });
    expect(throttle.check(addresses(100))).toMatchObject({ limit: "account-locked" });
    clock.advance({ ms: 1 });
    expect(throttle.check(addresses(100))).toBeNull();

    // One failure doesn't lock it again at once.
    expect(throttle.failed(addresses(100))).toBeNull();
    expect(throttle.check(addresses(100))).toBeNull();
  });

  it("doesn't count failures older than an hour towards a lock", () => {
    const { clock, throttle } = setup();
    for (let i = 0; i < 19; i += 1) throttle.failed(addresses(i));
    clock.advance({ ms: HOUR_MS });
    expect(throttle.failed(addresses(50))).toBeNull();
    expect(throttle.check(addresses(51))).toBeNull();
  });

  it("is not reached by a success having cleared the count", () => {
    const { throttle } = setup();
    for (let i = 0; i < 19; i += 1) throttle.failed(addresses(i));
    throttle.succeeded(addresses(0));
    expect(throttle.failed(addresses(20))).toBeNull();
  });
});

describe("SignInThrottle: failures per address", () => {
  it("refuses an address over the admin's limit, whatever the account", () => {
    const { clock, throttle } = setup([{ limit: 3, windowMs: MINUTE_MS }]);
    throttle.failed({ account: "a", address: "x" });
    throttle.failed({ account: "b", address: "x" });
    throttle.failed({ account: "c", address: "x" });

    expect(throttle.check({ account: "d", address: "x" })).toMatchObject({
      limit: "address",
      retryAfterMs: MINUTE_MS,
    });
    expect(throttle.check({ account: "d", address: "y" })).toBeNull();
    clock.advance({ ms: MINUTE_MS });
    expect(throttle.check({ account: "d", address: "x" })).toBeNull();
  });

  it("reports a refusal as first in its window only once", () => {
    const { clock, throttle } = setup([{ limit: 1, windowMs: MINUTE_MS }]);
    throttle.failed(keys);

    expect(throttle.check(keys)).toMatchObject({ firstInWindow: true });
    clock.advance({ ms: 1000 });
    expect(throttle.check(keys)).toMatchObject({ firstInWindow: false });

    clock.advance({ ms: MINUTE_MS });
    expect(throttle.check(keys)).toBeNull();
    throttle.failed(keys);
    expect(throttle.check(keys)).toMatchObject({ firstInWindow: true });
  });
});

function attempts(addressRules = [{ limit: 1000, windowMs: MINUTE_MS }]) {
  const { clock, throttle } = setup(addressRules);
  const recorded: NewAuditEntry[] = [];
  const audit: AuditRecorder = {
    record: (entry) => {
      recorded.push(entry);
    },
  };
  return { clock, recorded, attempts: new SignInAttempts(throttle, audit) };
}

describe("SignInAttempts", () => {
  const attempt: SignInAttempt = {
    account: "ana",
    memberId: "m1",
    origin: { ip: "203.0.113.7", userAgent: "ua" },
  };

  function admitError(subject: SignInAttempts): unknown {
    try {
      subject.admit(attempt);
      return undefined;
    } catch (error) {
      return error;
    }
  }

  it("admits an attempt under the limits and records nothing", () => {
    const { attempts: subject, recorded } = attempts();
    expect(admitError(subject)).toBeUndefined();
    expect(recorded).toEqual([]);
  });

  it("refuses with SignInThrottled and records sign-in.rate-limited once per window", () => {
    const { attempts: subject, recorded, clock } = attempts();
    for (let i = 0; i < 5; i += 1) subject.failed(attempt);

    const error = admitError(subject);
    expect(error).toBeInstanceOf(SignInThrottled);
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      type: "sign-in.rate-limited",
      details: { limit: "account-and-address", retryAfterSeconds: 1 },
      actor: { kind: "anonymous" },
      targetMemberId: "m1",
      outcome: "refused",
      origin: attempt.origin,
    });

    clock.advance({ ms: 100 });
    expect(admitError(subject)).toBeInstanceOf(SignInThrottled);
    expect(recorded).toHaveLength(1);
  });

  it("records sign-in.account-locked when a failure locks, and not again for refusals", () => {
    const { attempts: subject, recorded, clock } = attempts();
    for (let i = 0; i < 19; i += 1)
      subject.failed({ ...attempt, origin: { ip: `10.0.0.${i}`, userAgent: null } });
    expect(recorded).toEqual([]);

    subject.failed(attempt);

    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      type: "sign-in.account-locked",
      details: { lockedUntil: new Date(clock.now().getTime() + 15 * MINUTE_MS).toISOString() },
      targetMemberId: "m1",
      outcome: "refused",
    });
    expect(admitError(subject)).toBeInstanceOf(SignInThrottled);
    expect(recorded).toHaveLength(1);
  });

  it("succeeded clears the delay", () => {
    const { attempts: subject } = attempts();
    for (let i = 0; i < 6; i += 1) subject.failed(attempt);
    expect(admitError(subject)).toBeInstanceOf(SignInThrottled);
    subject.succeeded(attempt);
    expect(admitError(subject)).toBeUndefined();
  });

  it("keys an IPv6 address by its /64 and a missing address as unknown", () => {
    const { attempts: subject } = attempts();
    for (let i = 0; i < 5; i += 1) {
      subject.failed({ ...attempt, origin: { ip: `2001:db8:1:2::${i + 1}`, userAgent: null } });
    }
    const sameNetwork = { ...attempt, origin: { ip: "2001:db8:1:2:ffff::9", userAgent: null } };
    expect(() => {
      subject.admit(sameNetwork);
    }).toThrow(SignInThrottled);

    for (let i = 0; i < 5; i += 1)
      subject.failed({ ...attempt, origin: { ip: null, userAgent: null } });
    expect(() => {
      subject.admit({ ...attempt, origin: { ip: null, userAgent: null } });
    }).toThrow(SignInThrottled);
  });
});
