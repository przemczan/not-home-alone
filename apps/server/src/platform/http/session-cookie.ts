import type { FastifyReply, FastifyRequest } from "fastify";

/**
 * The session cookie. `__Host-` makes the browser refuse it unless it is Secure, has no Domain and
 * has Path=/, so no subdomain or plain-HTTP page can plant or read it.
 */
export const SESSION_COOKIE = "__Host-nha_session";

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
