import type { FastifyInstance } from "fastify";
import type { Clock } from "../clock.ts";
import { clientAddressKey, RateLimiter, type RateLimitRule } from "./rate-limit.ts";
import { requestContextOf, type RequestContext } from "./request-context.ts";

/** docs/accounts-and-access/decisions/0019-sign-in-rate-limits.md: 600 requests a minute. */
export const API_RATE_LIMIT: RateLimitRule = { limit: 600, windowMs: 60_000 };

export interface ApiRateLimitOptions {
  readonly clock: Clock;
  /** {@link API_RATE_LIMIT} when left out; tests pass a smaller one. */
  readonly rule?: RateLimitRule;
}

/**
 * Limits every API request, keyed by its session once the member is signed in, by its connection for
 * an integration session, and by the client's address otherwise, so members of one household behind
 * one address don't share a limit. Register it after the request context, which it reads the caller
 * from.
 */
export function registerApiRateLimit(app: FastifyInstance, options: ApiRateLimitOptions): void {
  const limiter = new RateLimiter([options.rule ?? API_RATE_LIMIT], options.clock);
  app.addHook("onRequest", async (request) => {
    if (!request.url.startsWith("/api/")) return;
    const context = requestContextOf(request);
    const key = limitKeyOf(context);
    limiter.assertAllowed(key, "Too many requests. Try again later.");
    limiter.record(key);
  });
}

function limitKeyOf({ caller, connection, clientAddress }: RequestContext): string {
  if (caller !== null) return `session:${caller.sessionId}`;
  if (connection !== null) return `connection:${connection.connectionId}`;
  return `address:${clientAddressKey(clientAddress)}`;
}
