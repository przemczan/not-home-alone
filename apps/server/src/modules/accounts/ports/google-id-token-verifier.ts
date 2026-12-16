import type { SsoIdentity } from "./sso-protocol.ts";

/**
 * Checks the ID token Android's account picker answered for a phone Google account
 * (docs/accounts-and-access/decisions/0026-phone-google-account-sign-in.md): Google's signature,
 * issuer, audience, times and nonce.
 */
export interface GoogleIdTokenVerifier {
  /**
   * The identity the token vouches for, its issuer always `GOOGLE_ISSUER`; throws
   * `SsoExchangeFailedError` for a token that doesn't check out.
   */
  verify(
    idToken: string,
    expected: { readonly audience: string; readonly nonce: string },
  ): Promise<SsoIdentity>;
}
