import { createHash, timingSafeEqual } from "node:crypto";

/**
 * The native app's one-time sign-in code
 * (docs/accounts-and-access/decisions/0016-mobile-app-sign-in.md): single use, about 60 seconds,
 * bound to the app's PKCE pair and to the link it was sent to.
 */

export const APP_SIGN_IN_CODE_LIFETIME_MS = 60 * 1000;

/** A code issued to the app. The code itself is never stored, only its SHA-256. */
export interface AppSignInCode {
  readonly id: string;
  readonly familyId: string;
  readonly memberId: string;
  readonly codeHash: Uint8Array;
  /** The base64url SHA-256 of the app's PKCE verifier (S256). */
  readonly codeChallenge: string;
  /** The app link the code was sent to; the swap must name it again. */
  readonly redirectUri: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  /** When the code was swapped; null until then. */
  readonly usedAt: Date | null;
  /** The app session the swap started; null before it, or once that session is gone. */
  readonly sessionId: string | null;
  /** The browser's address and user agent when the member confirmed. */
  readonly ip: string | null;
  readonly userAgent: string | null;
}

/** Whether the server sends codes to this link: an exact match, never a prefix or a pattern. */
export function isAllowedRedirectUri(
  redirectUri: string,
  allowedRedirectUris: readonly string[],
): boolean {
  return allowedRedirectUris.includes(redirectUri);
}

/** RFC 7636 S256: the base64url SHA-256 of the verifier, with no padding. */
export function codeChallengeOf(codeVerifier: string): string {
  return createHash("sha256").update(codeVerifier, "ascii").digest("base64url");
}

/** Whether the verifier is the one the challenge was made from, compared in constant time. */
export function verifierMatches(codeChallenge: string, codeVerifier: string): boolean {
  const expected = Buffer.from(codeChallenge, "ascii");
  const actual = Buffer.from(codeChallengeOf(codeVerifier), "ascii");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function hasExpired(code: Pick<AppSignInCode, "expiresAt">, now: Date): boolean {
  return now.getTime() >= code.expiresAt.getTime();
}

/** The app link with the given query parameters added, keeping any it has. */
export function appLinkWith(
  redirectUri: string,
  parameters: Readonly<Record<string, string>>,
): string {
  const url = new URL(redirectUri);
  for (const [name, value] of Object.entries(parameters)) url.searchParams.set(name, value);
  return url.href;
}
