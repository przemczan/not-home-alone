import { SESSION_COOKIE_NAME, WEBAUTHN_COOKIE_NAME } from "@nothomealone/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";

/**
 * The session cookie. `__Host-` makes the browser refuse it unless it is Secure, has no Domain and
 * has Path=/, so no subdomain or plain-HTTP page can plant or read it.
 */
export const SESSION_COOKIE = SESSION_COOKIE_NAME;

const attributes = {
  secure: true,
  httpOnly: true,
  sameSite: "strict",
  path: "/",
} as const;

export function sessionTokenOf(request: FastifyRequest): string | undefined {
  const token = request.cookies[SESSION_COOKIE];
  return token === undefined || token === "" ? undefined : token;
}

/** @param maxAgeSeconds - the longest the session may last; the server may end it sooner. */
export function setSessionCookie(reply: FastifyReply, token: string, maxAgeSeconds: number): void {
  void reply.setCookie(SESSION_COOKIE, token, { ...attributes, maxAge: maxAgeSeconds });
}

export function clearSessionCookie(reply: FastifyReply): void {
  void reply.clearCookie(SESSION_COOKIE, attributes);
}

/**
 * A sign-in waiting for its second factor: the challenge's token, for as long as the challenge
 * lasts (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md). The same flags as
 * the session cookie.
 */
export const CHALLENGE_COOKIE = "__Host-nha_challenge";

/** A challenge lasts 5 minutes; the server refuses it after, whatever the browser keeps. */
export const CHALLENGE_COOKIE_MAX_AGE_SECONDS = 5 * 60;

export function challengeTokenOf(request: FastifyRequest): string | undefined {
  const token = request.cookies[CHALLENGE_COOKIE];
  return token === undefined || token === "" ? undefined : token;
}

export function setChallengeCookie(reply: FastifyReply, token: string): void {
  void reply.setCookie(CHALLENGE_COOKIE, token, {
    ...attributes,
    maxAge: CHALLENGE_COOKIE_MAX_AGE_SECONDS,
  });
}

export function clearChallengeCookie(reply: FastifyReply): void {
  void reply.clearCookie(CHALLENGE_COOKIE, attributes);
}

/**
 * A WebAuthn ceremony between its options and its finish: the challenge's id, for as long as the
 * challenge lives (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md). The same
 * flags as the session cookie; the id alone opens nothing, as the challenge is used once.
 */
export const WEBAUTHN_COOKIE = WEBAUTHN_COOKIE_NAME;

/** A WebAuthn challenge lives 5 minutes; the server refuses it after, whatever the browser keeps. */
export const WEBAUTHN_COOKIE_MAX_AGE_SECONDS = 5 * 60;

export function webauthnChallengeIdOf(request: FastifyRequest): string | undefined {
  const id = request.cookies[WEBAUTHN_COOKIE];
  return id === undefined || id === "" ? undefined : id;
}

export function setWebauthnCookie(reply: FastifyReply, challengeId: string): void {
  void reply.setCookie(WEBAUTHN_COOKIE, challengeId, {
    ...attributes,
    maxAge: WEBAUTHN_COOKIE_MAX_AGE_SECONDS,
  });
}

export function clearWebauthnCookie(reply: FastifyReply): void {
  void reply.clearCookie(WEBAUTHN_COOKIE, attributes);
}

/**
 * An SSO flow on its way to the provider and back: the flow's token, for as long as the flow lasts
 * (docs/accounts-and-access/decisions/0002-sso-providers.md). Lax, unlike the others, as the
 * provider sends the browser back with a cross-site top-level GET, which a Strict cookie misses.
 */
export const SSO_FLOW_COOKIE = "__Host-nha_sso";

/** A flow lasts 10 minutes; the server refuses it after, whatever the browser keeps. */
export const SSO_FLOW_COOKIE_MAX_AGE_SECONDS = 10 * 60;

const ssoFlowAttributes = { ...attributes, sameSite: "lax" } as const;

export function ssoFlowTokenOf(request: FastifyRequest): string | undefined {
  const token = request.cookies[SSO_FLOW_COOKIE];
  return token === undefined || token === "" ? undefined : token;
}

export function setSsoFlowCookie(reply: FastifyReply, token: string): void {
  void reply.setCookie(SSO_FLOW_COOKIE, token, {
    ...ssoFlowAttributes,
    maxAge: SSO_FLOW_COOKIE_MAX_AGE_SECONDS,
  });
}

export function clearSsoFlowCookie(reply: FastifyReply): void {
  void reply.clearCookie(SSO_FLOW_COOKIE, ssoFlowAttributes);
}
