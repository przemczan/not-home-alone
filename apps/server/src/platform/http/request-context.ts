import type { FastifyBaseLogger, FastifyInstance, FastifyRequest } from "fastify";
import type { Caller, CallerResolver } from "./caller.ts";
import { clearSessionCookie, sessionTokenOf, setSessionCookie } from "./session-cookie.ts";

/** Sets or clears the answer's session cookie. */
export interface SessionCookie {
  /** @param maxAgeSeconds - the longest the session may last; the server may end it sooner. */
  set(token: string, maxAgeSeconds: number): void;
  clear(): void;
}

/** What a route handler knows about the request it answers, besides its input. */
export interface RequestContext {
  /** The family whose data the request reads and changes (0010-family-key.md). */
  readonly familyId: string;
  /** The signed-in member the request comes from, or null when signed out. */
  readonly caller: Caller | null;
  /** The client's address, through a proxy on loopback; for per-address limits. */
  readonly clientAddress: string;
  readonly sessionCookie: SessionCookie;
  /** The request's logger, which tags each line with the request's id. */
  readonly log: FastifyBaseLogger;
}

declare module "fastify" {
  interface FastifyRequest {
    requestContext: RequestContext | null;
  }
}

export interface RequestContextOptions {
  /** The instance's one family, which every request belongs to. */
  readonly familyId: string;
  readonly callers: CallerResolver;
}

/** Builds each API request's context, with its caller from the session cookie, before any handler runs. */
export function registerRequestContext(app: FastifyInstance, options: RequestContextOptions): void {
  app.decorateRequest("requestContext", null);
  app.addHook("onRequest", async (request, reply) => {
    // Only the API reads the session; the web app's files are the same for everyone.
    const token = request.url.startsWith("/api/") ? sessionTokenOf(request) : undefined;
    const caller = token === undefined ? null : options.callers.resolve(options.familyId, token);
    request.requestContext = {
      familyId: caller?.familyId ?? options.familyId,
      caller,
      clientAddress: request.ip,
      sessionCookie: {
        set: (sessionToken, maxAgeSeconds) => {
          setSessionCookie(reply, sessionToken, maxAgeSeconds);
        },
        clear: () => {
          clearSessionCookie(reply);
        },
      },
      log: caller === null ? request.log : request.log.child({ memberId: caller.memberId }),
    };
  });
}

/** The request's context; fails closed when the app was built without it. */
export function requestContextOf(request: FastifyRequest): RequestContext {
  if (request.requestContext === null) throw new Error("The request has no request context");
  return request.requestContext;
}
