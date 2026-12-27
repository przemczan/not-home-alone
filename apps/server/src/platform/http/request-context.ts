import type { FastifyBaseLogger, FastifyInstance, FastifyRequest } from "fastify";
import type { AuditOrigin } from "../audit/audit-entry.ts";
import type { Caller, CallerResolver, ConnectionCaller, SessionTransport } from "./caller.ts";
import {
  challengeTokenOf,
  clearChallengeCookie,
  clearSessionCookie,
  clearSsoFlowCookie,
  clearWebauthnCookie,
  sessionTokenOf,
  setChallengeCookie,
  setSessionCookie,
  setSsoFlowCookie,
  setWebauthnCookie,
  ssoFlowTokenOf,
  webauthnChallengeIdOf,
} from "./session-cookie.ts";
import { sessionCredentialOf, sessionTransportOf } from "./session-credential.ts";

/** A longer user agent is cut, so no client fills the audit log with one header. */
export const USER_AGENT_MAX_LENGTH = 512;

/** Sets or clears the answer's session cookie; does nothing for a request carrying a bearer token. */
export interface SessionCookie {
  /** @param maxAgeSeconds - the longest the session may last; the server may end it sooner. */
  set(token: string, maxAgeSeconds: number): void;
  clear(): void;
}

/** Reads, sets or clears the cookie of a sign-in waiting for its second factor. */
export interface ChallengeCookie {
  /** The request's challenge token, or undefined without one. */
  readonly token: string | undefined;
  set(token: string): void;
  clear(): void;
}

/** Reads, sets or clears the cookie of an SSO flow on its way to the provider and back. */
export interface SsoFlowCookie {
  /** The request's flow token, or undefined without one. */
  readonly token: string | undefined;
  set(token: string): void;
  clear(): void;
}

/** Reads, sets or clears the cookie naming a WebAuthn ceremony's challenge. */
export interface WebauthnCookie {
  /** The request's challenge id, or undefined without one. */
  readonly challengeId: string | undefined;
  set(challengeId: string): void;
  clear(): void;
}

/** What a route handler knows about the request it answers, besides its input. */
export interface RequestContext {
  /** The family whose data the request reads and changes (0010-family-key.md). */
  readonly familyId: string;
  /** The signed-in member the request comes from, or null when signed out. */
  readonly caller: Caller | null;
  /**
   * The integration session the request comes from, or null; never together with a caller. Only a
   * route open to connections ever runs with one.
   */
  readonly connection: ConnectionCaller | null;
  /** How the request carries its session: a browser's cookie or the native app's bearer header. */
  readonly transport: SessionTransport;
  /** The client's address, through a proxy on loopback; for per-address limits. */
  readonly clientAddress: string;
  /** The client's `User-Agent`, at most {@link USER_AGENT_MAX_LENGTH} characters; null with none. */
  readonly userAgent: string | null;
  readonly sessionCookie: SessionCookie;
  readonly challengeCookie: ChallengeCookie;
  readonly ssoFlowCookie: SsoFlowCookie;
  readonly webauthnCookie: WebauthnCookie;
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

/**
 * Builds each API request's context, with its caller from the session cookie or the
 * `Authorization: Bearer` header, before any handler runs.
 */
export function registerRequestContext(app: FastifyInstance, options: RequestContextOptions): void {
  app.decorateRequest("requestContext", null);
  app.addHook("onRequest", async (request, reply) => {
    // Only the API reads the session; the web app's files are the same for everyone.
    const credential = request.url.startsWith("/api/")
      ? sessionCredentialOf(request.headers, sessionTokenOf(request))
      : undefined;
    const caller =
      credential === undefined ? null : options.callers.resolve(options.familyId, credential);
    const connection =
      credential === undefined || caller !== null
        ? null
        : options.callers.resolveConnection(options.familyId, credential);
    const transport = sessionTransportOf(request.headers);
    request.requestContext = {
      familyId: caller?.familyId ?? options.familyId,
      caller,
      connection,
      transport,
      clientAddress: request.ip,
      userAgent: userAgentOf(request),
      sessionCookie:
        transport === "bearer"
          ? bearerSessionCookie
          : {
              set: (sessionToken, maxAgeSeconds) => {
                setSessionCookie(reply, sessionToken, maxAgeSeconds);
              },
              clear: () => {
                clearSessionCookie(reply);
              },
            },
      challengeCookie: {
        token: request.url.startsWith("/api/") ? challengeTokenOf(request) : undefined,
        set: (challengeToken) => {
          setChallengeCookie(reply, challengeToken);
        },
        clear: () => {
          clearChallengeCookie(reply);
        },
      },
      ssoFlowCookie: {
        token: request.url.startsWith("/api/") ? ssoFlowTokenOf(request) : undefined,
        set: (flowToken) => {
          setSsoFlowCookie(reply, flowToken);
        },
        clear: () => {
          clearSsoFlowCookie(reply);
        },
      },
      webauthnCookie: {
        challengeId: request.url.startsWith("/api/") ? webauthnChallengeIdOf(request) : undefined,
        set: (challengeId) => {
          setWebauthnCookie(reply, challengeId);
        },
        clear: () => {
          clearWebauthnCookie(reply);
        },
      },
      log: loggerOf(request, caller, connection),
    };
  });
}

/** The request's logger, whose lines name the member or the connection it comes from. */
function loggerOf(
  request: FastifyRequest,
  caller: Caller | null,
  connection: ConnectionCaller | null,
): FastifyBaseLogger {
  if (caller !== null) return request.log.child({ memberId: caller.memberId });
  if (connection !== null) return request.log.child({ connectionId: connection.connectionId });
  return request.log;
}

/** A bearer request's session lives in the app, never in a cookie. */
const bearerSessionCookie: SessionCookie = {
  set: () => undefined,
  clear: () => undefined,
};

/** Where the request came from, as the audit log records it. */
export function auditOriginOf(context: RequestContext): AuditOrigin {
  return { ip: context.clientAddress, userAgent: context.userAgent };
}

function userAgentOf(request: FastifyRequest): string | null {
  const userAgent = request.headers["user-agent"];
  if (userAgent === undefined || userAgent === "") return null;
  return userAgent.slice(0, USER_AGENT_MAX_LENGTH);
}

/** The request's context; fails closed when the app was built without it. */
export function requestContextOf(request: FastifyRequest): RequestContext {
  if (request.requestContext === null) throw new Error("The request has no request context");
  return request.requestContext;
}
