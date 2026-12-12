import { isIPv4, isIPv6 } from "node:net";
import { problemTypes } from "@nothomealone/contracts";
import type { Clock } from "../clock.ts";
import { HttpProblem } from "./problems.ts";

/** At most `limit` counted events in any `windowMs`. */
export interface RateLimitRule {
  readonly limit: number;
  readonly windowMs: number;
}

/** How often, in counted events, keys with no event left in any window are dropped. */
const SWEEP_EVERY = 1000;

/**
 * An in-memory sliding-window limit per key, such as a client's address: it counts the events a
 * caller {@link record}s and refuses once any rule's window holds its limit. It keeps at most the
 * largest limit's timestamps per key, and lives as long as the process.
 */
export class RateLimiter {
  readonly #rules: readonly RateLimitRule[];
  readonly #clock: Clock;
  readonly #events = new Map<string, number[]>();
  readonly #longestWindowMs: number;
  readonly #largestLimit: number;
  #recordedSinceSweep = 0;

  constructor(rules: readonly RateLimitRule[], clock: Clock) {
    if (rules.length === 0) throw new Error("A rate limiter needs at least one rule");
    this.#rules = rules;
    this.#clock = clock;
    this.#longestWindowMs = Math.max(...rules.map((rule) => rule.windowMs));
    this.#largestLimit = Math.max(...rules.map((rule) => rule.limit));
  }

  /**
   * Throws a 429 `rate-limited`, with `Retry-After`, when the key is over any rule's limit; `detail`
   * says whose attempts they are.
   */
  assertAllowed(
    key: string,
    detail = "Too many attempts from this address. Try again later.",
  ): void {
    const retryAfterMs = this.retryAfterMs(key);
    if (retryAfterMs === 0) return;
    throw new HttpProblem(429, problemTypes.rateLimited, {
      detail,
      headers: { "retry-after": String(Math.ceil(retryAfterMs / 1000)) },
    });
  }

  /** How long until the key is allowed again; 0 when it is now. */
  retryAfterMs(key: string): number {
    const now = this.#clock.now().getTime();
    const events = this.#events.get(key) ?? [];
    let wait = 0;
    for (const rule of this.#rules) {
      const inWindow = events.filter((time) => time > now - rule.windowMs);
      if (inWindow.length < rule.limit) continue;
      // The window frees a place once its oldest event that keeps the count at the limit leaves.
      const freeing = inWindow[inWindow.length - rule.limit];
      if (freeing !== undefined) wait = Math.max(wait, freeing + rule.windowMs - now);
    }
    return wait;
  }

  record(key: string): void {
    const now = this.#clock.now().getTime();
    const events = (this.#events.get(key) ?? []).filter(
      (time) => time > now - this.#longestWindowMs,
    );
    events.push(now);
    this.#events.set(key, events.slice(-this.#largestLimit));
    this.#recordedSinceSweep += 1;
    if (this.#recordedSinceSweep >= SWEEP_EVERY) this.#sweep(now);
  }

  #sweep(now: number): void {
    this.#recordedSinceSweep = 0;
    for (const [key, events] of this.#events) {
      if (events.every((time) => time <= now - this.#longestWindowMs)) this.#events.delete(key);
    }
  }
}

/**
 * The key a client's address is limited by: an IPv4 address as it is, an IPv6 address by its /64,
 * which one household or host usually holds whole.
 */
export function clientAddressKey(address: string): string {
  const mappedIPv4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  if (mappedIPv4 !== undefined) return mappedIPv4;
  if (isIPv4(address) || !isIPv6(address)) return address;
  return `${expandIPv6(address).slice(0, 4).join(":")}::/64`;
}

function groupsOf(part: string): string[] {
  return part === "" ? [] : part.split(":");
}

/** The eight groups of an IPv6 address, each without leading zeros. */
function expandIPv6(address: string): string[] {
  const withoutZone = address.split("%")[0] ?? address;
  const [head = "", tail] = withoutZone.split("::");
  const headGroups = groupsOf(head);
  const tailGroups = tail === undefined ? [] : groupsOf(tail);
  const zeros = Array.from({ length: 8 - headGroups.length - tailGroups.length }, () => "0");
  return [...headGroups, ...zeros, ...tailGroups].map((group) =>
    Number.parseInt(group, 16).toString(16),
  );
}
