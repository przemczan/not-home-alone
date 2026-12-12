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
