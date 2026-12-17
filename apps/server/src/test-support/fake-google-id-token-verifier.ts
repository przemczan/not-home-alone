import { randomBytes } from "node:crypto";
import { GOOGLE_ISSUER } from "@nothomealone/contracts";
import {
  SsoExchangeFailedError,
  type GoogleIdTokenVerifier,
  type SsoIdentity,
} from "../modules/accounts/index.ts";

/** The Google account a fake ID token is for: its subject, and an email for display. */
export interface FakeGoogleAccount {
  readonly subject: string;
  readonly email?: string;
  /** Whether the provider marked the email verified; left out, it says nothing. */
  readonly emailVerified?: boolean;
}

/** What the fake ID token says besides the account, as Google would have signed it. */
export interface FakeIdTokenClaims {
  readonly audience: string;
  readonly nonce: string;
  /** Whether it expired, which Google's real `exp` would tell. */
  readonly expired?: boolean;
}

interface Issued {
  readonly account: FakeGoogleAccount;
  readonly claims: FakeIdTokenClaims;
}

/**
 * A Google ID token verifier that reaches no Google: a test has Android's account picker answer a
 * token with {@link FakeGoogleIdTokenVerifier.idToken}, and the fake checks its audience, nonce and
 * expiry as the real one checks the signed claims. Any other string is a token Google didn't sign.
 */
export class FakeGoogleIdTokenVerifier implements GoogleIdTokenVerifier {
  /** Every token the fake handed out, which must never reach an audit entry. */
  readonly secrets = new Set<string>();
  readonly #tokens = new Map<string, Issued>();

  /** The ID token the account picker answers for `account`. */
  idToken(account: FakeGoogleAccount, claims: FakeIdTokenClaims): string {
    const token = `fake-google-id-token.${randomBytes(16).toString("base64url")}`;
    this.secrets.add(token);
    this.#tokens.set(token, { account, claims });
    return token;
  }

  async verify(
    idToken: string,
    expected: { readonly audience: string; readonly nonce: string },
  ): Promise<SsoIdentity> {
    const issued = this.#tokens.get(idToken);
    if (
      issued === undefined ||
      issued.claims.expired === true ||
      issued.claims.audience !== expected.audience ||
      issued.claims.nonce !== expected.nonce
    ) {
      throw new SsoExchangeFailedError("The fake Google refused the ID token");
    }
    return {
      issuer: GOOGLE_ISSUER,
      subject: issued.account.subject,
      ...(issued.account.email === undefined ? {} : { email: issued.account.email }),
      ...(issued.account.emailVerified === undefined
        ? {}
        : { emailVerified: issued.account.emailVerified }),
    };
  }
}
