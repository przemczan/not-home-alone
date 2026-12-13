import { RateLimiter, type RateLimitRule } from "../../../platform/http/rate-limit.ts";
import type { Clock } from "../ports/clock.ts";

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;

// docs/accounts-and-access/decisions/0019-sign-in-rate-limits.md
/** Failures for one account from one address before each further try waits. */
export const DELAY_AFTER_FAILURES = 5;
export const FIRST_DELAY_MS = SECOND_MS;
export const LONGEST_DELAY_MS = MINUTE_MS;
/** Failures for one account from any address, within {@link FAILURES_FORGOTTEN_AFTER_MS}, that lock it. */
export const LOCK_AFTER_FAILURES = 20;
export const LOCK_MS = 15 * MINUTE_MS;
export const FAILURES_FORGOTTEN_AFTER_MS = HOUR_MS;

/** How often, in failures, keys with nothing left to remember are dropped. */
const SWEEP_EVERY = 1000;

/** One sign-in attempt's keys: the account by its normalized username, and the client's address key. */
export interface SignInAttemptKeys {
  readonly account: string;
  readonly address: string;
}

/** Which limit refuses an attempt, before its password is checked. */
export type SignInLimit = "address" | "account-and-address" | "account-locked";

export interface SignInRefusal {
  readonly limit: SignInLimit;
  readonly retryAfterMs: number;
  /** Whether this is the first refusal by this limit for this key since it was last hit. */
  readonly firstInWindow: boolean;
}

export interface SignInThrottleDependencies {
  readonly clock: Clock;
  /** The per-address limits on failed sign-ins, read on each attempt: an admin's setting. */
  readonly addressRules: () => readonly RateLimitRule[];
}

/**
 * The sign-in limits of 0019, in memory, so a restart clears them. Only failures count. An unknown
 * username is keyed like any other, so it is delayed and locked the same way as a known one.
 */
export class SignInThrottle {
  readonly #clock: Clock;
  readonly #addressFailures: RateLimiter;
  readonly #accountAddressFailures = new Map<string, number[]>();
  readonly #accountFailures = new Map<string, number[]>();
  readonly #lockedUntil = new Map<string, number>();
  /** Until when each limit's key was last refused, so a hit is reported once per window. */
  readonly #refusedUntil = new Map<string, number>();
  #failuresSinceSweep = 0;

  constructor(dependencies: SignInThrottleDependencies) {
    this.#clock = dependencies.clock;
    this.#addressFailures = new RateLimiter(dependencies.addressRules, dependencies.clock);
  }

  /** The limit that refuses the attempt, or null when it may go on to its password check. */
  check(keys: SignInAttemptKeys): SignInRefusal | null {
    const now = this.#now();
    const addressWait = this.#addressFailures.retryAfterMs(keys.address);
    if (addressWait > 0) return this.#refusal("address", keys.address, addressWait, now);
    const lockedUntil = this.#lockedUntil.get(keys.account) ?? 0;
    if (lockedUntil > now) {
      return this.#refusal("account-locked", keys.account, lockedUntil - now, now);
    }
    const delayUntil = this.#delayUntil(keys, now);
    if (delayUntil > now) {
      return this.#refusal("account-and-address", accountAddressKey(keys), delayUntil - now, now);
    }
    return null;
  }

  /**
   * The address limit that refuses an attempt with no account, such as an SSO sign-in, which
   * matches the provider's identity rather than a username; null when it may go on.
   */
  checkAddress(address: string): SignInRefusal | null {
    const addressWait = this.#addressFailures.retryAfterMs(address);
    return addressWait > 0 ? this.#refusal("address", address, addressWait, this.#now()) : null;
  }

  /** Counts a failed attempt with no account against the address alone. */
  failedAtAddress(address: string): void {
    this.#addressFailures.record(address);
  }

  /** Counts a failed attempt; answers until when the account is locked, if this failure locked it. */
  failed(keys: SignInAttemptKeys): Date | null {
    const now = this.#now();
    this.#addressFailures.record(keys.address);
    const pairKey = accountAddressKey(keys);
    this.#accountAddressFailures.set(pairKey, [
      ...recent(this.#accountAddressFailures.get(pairKey), now),
      now,
    ]);
    const accountFailures = [...recent(this.#accountFailures.get(keys.account), now), now];
    this.#sweepNow(now);
    if (accountFailures.length < LOCK_AFTER_FAILURES) {
      this.#accountFailures.set(keys.account, accountFailures);
      return null;
    }
    // The lock starts the count again, so the account isn't locked again the moment it opens.
    this.#accountFailures.delete(keys.account);
    const lockedUntil = now + LOCK_MS;
    this.#lockedUntil.set(keys.account, lockedUntil);
    return new Date(lockedUntil);
  }

  /** A successful sign-in clears the account's delay and lock counts; the address's stay. */
  succeeded(keys: SignInAttemptKeys): void {
    this.#accountAddressFailures.delete(accountAddressKey(keys));
    this.#accountFailures.delete(keys.account);
  }

  #delayUntil(keys: SignInAttemptKeys, now: number): number {
    const failures = recent(this.#accountAddressFailures.get(accountAddressKey(keys)), now);
    const last = failures.at(-1);
    if (failures.length < DELAY_AFTER_FAILURES || last === undefined) return 0;
    const doublings = failures.length - DELAY_AFTER_FAILURES;
    return last + Math.min(FIRST_DELAY_MS * 2 ** doublings, LONGEST_DELAY_MS);
  }

  #refusal(limit: SignInLimit, key: string, retryAfterMs: number, now: number): SignInRefusal {
    const refusedKey = `${limit}\n${key}`;
    const firstInWindow = (this.#refusedUntil.get(refusedKey) ?? 0) <= now;
    if (firstInWindow) this.#refusedUntil.set(refusedKey, now + retryAfterMs);
    return { limit, retryAfterMs, firstInWindow };
  }

  #sweepNow(now: number): void {
    this.#failuresSinceSweep += 1;
    if (this.#failuresSinceSweep < SWEEP_EVERY) return;
    this.#failuresSinceSweep = 0;
    for (const failures of [this.#accountAddressFailures, this.#accountFailures]) {
      for (const [key, times] of failures) {
        if (recent(times, now).length === 0) failures.delete(key);
      }
    }
    for (const until of [this.#lockedUntil, this.#refusedUntil]) {
      for (const [key, time] of until) if (time <= now) until.delete(key);
    }
  }

  #now(): number {
    return this.#clock.now().getTime();
  }
}

function accountAddressKey(keys: SignInAttemptKeys): string {
  return `${keys.account}\n${keys.address}`;
}

/** The failures not yet forgotten. */
function recent(times: readonly number[] | undefined, now: number): number[] {
  return (times ?? []).filter((time) => time > now - FAILURES_FORGOTTEN_AFTER_MS);
}
