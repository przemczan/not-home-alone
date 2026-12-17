import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { GOOGLE_ISSUER } from "../../domain/sso.ts";
import type { Clock } from "../../ports/clock.ts";
import type { GoogleIdTokenVerifier } from "../../ports/google-id-token-verifier.ts";
import { SsoExchangeFailedError, type SsoIdentity } from "../../ports/sso-protocol.ts";

/** Where Google publishes the keys its ID tokens are signed with. */
export const GOOGLE_KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs";

/** Google's ID tokens name their issuer with or without `https://`, as Google's docs say. */
const GOOGLE_TOKEN_ISSUERS = [GOOGLE_ISSUER, "accounts.google.com"];

/** As openid-client's default, which checks the browser's Google sign-ins. */
const CLOCK_TOLERANCE_SECONDS = 30;

/** As openid-client, which refuses an ID token issued more than an hour ago. */
const MAX_TOKEN_AGE_SECONDS = 3600;

/**
 * The issuer Google providers store for an ID token's `iss`, which Google sets with or without
 * `https://`; null for any other issuer.
 */
export function normalisedGoogleIssuer(issuer: string | undefined): string | null {
  return issuer !== undefined && GOOGLE_TOKEN_ISSUERS.includes(issuer) ? GOOGLE_ISSUER : null;
}

export interface JoseGoogleIdTokenVerifierOptions {
  readonly clock: Clock;
  /** Google's published keys, fetched and cached by jose, when left out; tests pass local ones. */
  readonly keys?: JWTVerifyGetKey;
  /** How long fetching Google's keys may take; 10 seconds when left out. */
  readonly timeoutMs?: number;
}

/**
 * {@link GoogleIdTokenVerifier} with jose: an RS256 signature by one of Google's keys, Google's
 * issuer, the audience, `exp` and `iat` on the app's clock, a subject, and the nonce.
 */
export class JoseGoogleIdTokenVerifier implements GoogleIdTokenVerifier {
  readonly #clock: Clock;
  readonly #keys: JWTVerifyGetKey;

  constructor(options: JoseGoogleIdTokenVerifierOptions) {
    this.#clock = options.clock;
    this.#keys =
      options.keys ??
      createRemoteJWKSet(new URL(GOOGLE_KEYS_URL), {
        timeoutDuration: options.timeoutMs ?? 10_000,
      });
  }

  async verify(
    idToken: string,
    expected: { readonly audience: string; readonly nonce: string },
  ): Promise<SsoIdentity> {
    try {
      const { payload } = await jwtVerify(idToken, this.#keys, {
        algorithms: ["RS256"],
        audience: expected.audience,
        issuer: GOOGLE_TOKEN_ISSUERS,
        clockTolerance: CLOCK_TOLERANCE_SECONDS,
        // Also refuses an `iat` in the future, which jose checks only with a maximum age.
        maxTokenAge: MAX_TOKEN_AGE_SECONDS,
        currentDate: this.#clock.now(),
        requiredClaims: ["exp", "iat", "sub"],
      });
      const issuer = normalisedGoogleIssuer(payload.iss);
      if (issuer === null) throw new SsoExchangeFailedError("The ID token names another issuer");
      if (payload.sub === undefined || payload.sub === "") {
        throw new SsoExchangeFailedError("The ID token names no subject");
      }
      if (payload["nonce"] !== expected.nonce) {
        throw new SsoExchangeFailedError("The ID token carries another nonce");
      }
      const { email, name } = payload;
      return {
        issuer,
        subject: payload.sub,
        ...(typeof email === "string"
          ? { email, emailVerified: payload["email_verified"] === true }
          : {}),
        ...(typeof name === "string" ? { name } : {}),
      };
    } catch (error) {
      if (error instanceof SsoExchangeFailedError) throw error;
      // jose's message says which check failed; it never holds the token.
      throw new SsoExchangeFailedError(error instanceof Error ? error.message : String(error), {
        cause: error,
      });
    }
  }
}
