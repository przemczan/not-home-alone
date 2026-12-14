import { RateLimiter } from "../../../platform/http/rate-limit.ts";
import type { Clock } from "../ports/clock.ts";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

// docs/calendar/decisions/0013-ical-feed-as-built.md
/** Wrong links from one address in any minute; the next one blocks it. */
export const WRONG_LINKS_PER_MINUTE = 20;
/** How long an address that tried too many wrong links is refused, valid links included. */
export const ADDRESS_BLOCK_MS = 15 * MINUTE_MS;
/** Fetches of one link in any hour, 200 and 304 alike: a phone asks every 15 minutes or so. */
export const FETCHES_PER_HOUR = 60;

/**
 * The feed's limits, in memory, so a restart clears them: guessing links from an address blocks
 * it, and a link fetched far more often than a calendar does waits. Checked in this order: the
 * address's block, then the link, then the link's fetches.
 */
export class FeedThrottle {
  readonly #clock: Clock;
  readonly #wrongLinks: RateLimiter;
  readonly #fetches: RateLimiter;
  readonly #blockedUntil = new Map<string, number>();

  constructor(clock: Clock) {
    this.#clock = clock;
    this.#wrongLinks = new RateLimiter(
      [{ limit: WRONG_LINKS_PER_MINUTE, windowMs: MINUTE_MS }],
      clock,
    );
    this.#fetches = new RateLimiter([{ limit: FETCHES_PER_HOUR, windowMs: HOUR_MS }], clock);
  }

  /** How long the address is still blocked for; 0 when it isn't. */
  addressWaitMs(address: string): number {
    const blockedUntil = this.#blockedUntil.get(address);
    if (blockedUntil === undefined) return 0;
    const wait = blockedUntil - this.#now();
    if (wait > 0) return wait;
    this.#blockedUntil.delete(address);
    return 0;
  }

  /**
   * Counts a wrong link from the address; answers how long it is blocked for when this one was one
   * too many, otherwise 0.
   */
  wrongLink(address: string): number {
    if (this.#wrongLinks.retryAfterMs(address) === 0) {
      this.#wrongLinks.record(address);
      return 0;
    }
    const now = this.#now();
    for (const [blocked, until] of this.#blockedUntil) {
      if (until <= now) this.#blockedUntil.delete(blocked);
    }
    this.#blockedUntil.set(address, now + ADDRESS_BLOCK_MS);
    return ADDRESS_BLOCK_MS;
  }

  /**
   * Counts a fetch of the link by its public id; answers how long until it may be fetched again
   * when it is over its limit, counting nothing, otherwise 0.
   */
  fetched(linkId: string): number {
    const wait = this.#fetches.retryAfterMs(linkId);
    if (wait === 0) this.#fetches.record(linkId);
    return wait;
  }

  #now(): number {
    return this.#clock.now().getTime();
  }
}
