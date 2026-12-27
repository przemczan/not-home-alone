import type { IncomingHttpHeaders } from "node:http";
import type { SessionCredential, SessionTransport } from "./caller.ts";

/** The `Bearer` scheme, whose name is case-insensitive (RFC 9110 §11.1). */
const BEARER_SCHEME_PATTERN = /^Bearer(?: |$)/i;

/** RFC 6750 §2.1's `b64token`, after the scheme. */
const BEARER_PATTERN = /^Bearer +([A-Za-z0-9\-._~+/]+=*) *$/i;

/**
 * How the request carries its session: a request with an `Authorization: Bearer` header carries
 * it there alone, whatever cookie it has, so a native app's request never falls back to a cookie.
 * Another scheme, such as the `Basic` credentials a browser keeps for a proxy in front of the
 * instance and sends on its own, is no session: the request is a browser's, by its cookie, with
 * the cookie's origin checks.
 */
export function sessionTransportOf(headers: IncomingHttpHeaders): SessionTransport {
  const { authorization } = headers;
  return authorization !== undefined && BEARER_SCHEME_PATTERN.test(authorization)
    ? "bearer"
    : "cookie";
}

/**
 * The request's session credential: its `Authorization: Bearer` token, or else its session
 * cookie; undefined with neither, or with a bearer header whose token is malformed.
 * A token is never read from the query string, where logs and the history would keep it.
 *
 * @param sessionCookie - the request's session cookie, undefined without one.
 */
export function sessionCredentialOf(
  headers: IncomingHttpHeaders,
  sessionCookie: string | undefined,
): SessionCredential | undefined {
  const transport = sessionTransportOf(headers);
  const token = transport === "bearer" ? bearerTokenOf(headers.authorization) : sessionCookie;
  return token === undefined || token === "" ? undefined : { token, transport };
}

/** The header's `Bearer` token; undefined with none, another scheme or a malformed token. */
export function bearerTokenOf(authorization: string | undefined): string | undefined {
  return authorization === undefined ? undefined : BEARER_PATTERN.exec(authorization)?.[1];
}
