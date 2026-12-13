import type { FastifyInstance } from "fastify";
import type { Clock } from "../clock.ts";
import { clientAddressKey, RateLimiter, type RateLimitRule } from "./rate-limit.ts";
import { requestContextOf } from "./request-context.ts";

/** docs/accounts-and-access/decisions/0019-sign-in-rate-limits.md: 600 requests a minute. */
export const API_RATE_LIMIT: RateLimitRule = { limit: 600, windowMs: 60_000 };

export interface ApiRateLimitOptions {
  readonly clock: Clock;
  /** {@link API_RATE_LIMIT} when left out; tests pass a smaller one. */
  readonly rule?: RateLimitRule;
}

/**
 * Limits every API request, keyed by its session once the member is signed in and by the client's
 * address before, so members of one household behind one address don't share a limit. Register it
 * after the request context, which it reads the caller from.
 */
export function registerApiRateLimit(app: FastifyInstance, options: ApiRateLimitOptions): void {
  const limiter = new RateLimiter([options.rule ?? API_RATE_LIMIT], options.clock);
  app.addHook("onRequest", async (request) => {
    if (!request.url.startsWith("/api/")) return;
    const context = requestContextOf(request);
    const key =
      context.caller === null
        ? `address:${clientAddressKey(context.clientAddress)}`
        : `session:${context.caller.sessionId}`;
    limiter.assertAllowed(key, "Too many requests. Try again later.");
    limiter.record(key);
  });
}
