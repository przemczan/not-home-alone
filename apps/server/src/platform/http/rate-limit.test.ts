import { problemTypes } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { FakeClock } from "../../test-support/fake-clock.ts";
import { HttpProblem } from "./problems.ts";
import { clientAddressKey, RateLimiter } from "./rate-limit.ts";

const MINUTE_MS = 60_000;

/** The error `assertAllowed` throws, or undefined when it allows the key. */
function refusalOf(limiter: RateLimiter, key: string): unknown {
  try {
    limiter.assertAllowed(key);
    return undefined;
  } catch (error) {
    return error;
  }
}

describe("RateLimiter", () => {
  it("allows up to the limit in a window, then refuses with 429 and Retry-After", () => {
    const clock = new FakeClock();
    const limiter = new RateLimiter([{ limit: 3, windowMs: MINUTE_MS }], clock);
    for (let i = 0; i < 3; i += 1) {
      expect(refusalOf(limiter, "a")).toBeUndefined();
      limiter.record("a");
    }
    const refusal = refusalOf(limiter, "a");
    expect(refusal).toBeInstanceOf(HttpProblem);
    expect(refusal).toMatchObject({
      status: 429,
      type: problemTypes.rateLimited,
      headers: { "retry-after": "60" },
    });
  });

  it("keeps each key apart", () => {
    const clock = new FakeClock();
    const limiter = new RateLimiter([{ limit: 1, windowMs: MINUTE_MS }], clock);
    limiter.record("a");
    expect(limiter.retryAfterMs("a")).toBe(MINUTE_MS);
    expect(limiter.retryAfterMs("b")).toBe(0);
  });

  it("slides: a place frees when the oldest counted event leaves the window", () => {
    const clock = new FakeClock();
    const limiter = new RateLimiter([{ limit: 2, windowMs: MINUTE_MS }], clock);
    limiter.record("a");
    clock.advance({ ms: 20_000 });
    limiter.record("a");
    expect(limiter.retryAfterMs("a")).toBe(40_000);
    clock.advance({ ms: 39_999 });
    expect(limiter.retryAfterMs("a")).toBe(1);
    clock.advance({ ms: 1 });
    expect(limiter.retryAfterMs("a")).toBe(0);
    limiter.record("a");
    // The second event is now the oldest of the two in the window.
    expect(limiter.retryAfterMs("a")).toBe(20_000);
  });

  it("rounds Retry-After up to whole seconds", () => {
    const clock = new FakeClock();
    const limiter = new RateLimiter([{ limit: 1, windowMs: MINUTE_MS }], clock);
    limiter.record("a");
    clock.advance({ ms: 59_500 });
    expect(refusalOf(limiter, "a")).toMatchObject({ headers: { "retry-after": "1" } });
  });

  it("waits for the longest of several rules", () => {
    const clock = new FakeClock();
    const limiter = new RateLimiter(
      [
        { limit: 3, windowMs: MINUTE_MS },
        { limit: 5, windowMs: 60 * MINUTE_MS },
      ],
      clock,
    );
    for (let i = 0; i < 5; i += 1) {
      limiter.record("a");
      clock.advance({ minutes: 1 });
    }
    // Under the minute's limit, but the hour holds 5, the first from 5 minutes ago.
    expect(limiter.retryAfterMs("a")).toBe(55 * MINUTE_MS);
  });

  it("applies a rule changed in its getter from the next call", () => {
    const clock = new FakeClock();
    let rules = [{ limit: 3, windowMs: MINUTE_MS }];
    const limiter = new RateLimiter(() => rules, clock);
    limiter.record("a");
    limiter.record("a");
    expect(limiter.retryAfterMs("a")).toBe(0);

    rules = [{ limit: 2, windowMs: 2 * MINUTE_MS }];
    expect(limiter.retryAfterMs("a")).toBe(2 * MINUTE_MS);

    rules = [{ limit: 10, windowMs: MINUTE_MS }];
    expect(limiter.retryAfterMs("a")).toBe(0);
  });

  it("needs a rule from a getter too, when the getter answers none", () => {
    const limiter = new RateLimiter(() => [], new FakeClock());
    expect(() => limiter.retryAfterMs("a")).toThrow("at least one rule");
  });

  it("needs a rule", () => {
    expect(() => new RateLimiter([], new FakeClock())).toThrow("at least one rule");
  });
});

describe("clientAddressKey", () => {
  it("keys an IPv4 address as it is", () => {
    expect(clientAddressKey("203.0.113.7")).toBe("203.0.113.7");
  });

  it("keys an IPv4-mapped IPv6 address as its IPv4 address", () => {
    expect(clientAddressKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(clientAddressKey("::FFFF:203.0.113.7")).toBe("203.0.113.7");
  });

  it("keys an IPv6 address by its /64, however it is written", () => {
    const key = clientAddressKey("2001:db8:1:2:aaaa:bbbb:cccc:dddd");
    expect(key).toBe("2001:db8:1:2::/64");
    expect(clientAddressKey("2001:0db8:0001:0002::1")).toBe(key);
    expect(clientAddressKey("2001:DB8:1:2:ffff::")).toBe(key);
    expect(clientAddressKey("2001:db8:1:2::5%eth0")).toBe(key);
    expect(clientAddressKey("2001:db8:1:3::1")).not.toBe(key);
  });

  it("expands :: wherever it stands", () => {
    expect(clientAddressKey("::1")).toBe("0:0:0:0::/64");
    expect(clientAddressKey("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(clientAddressKey("fe80::")).toBe("fe80:0:0:0::/64");
  });

  it("leaves anything else as it is", () => {
    expect(clientAddressKey("not an address")).toBe("not an address");
  });
});
