import type { SsoProviderKind } from "../domain/sso.ts";

/**
 * The identity a provider vouched for. Only (issuer, subject) ever matches a sign-in; `email` and
 * `name` are for display, and a verified `email` may become the member's account email
 * (docs/accounts-and-access/decisions/0027-confirmed-email.md).
 */
export interface SsoIdentity {
  readonly issuer: string;
  readonly subject: string;
  readonly email?: string;
  /**
   * Whether the provider marked `email` verified: OpenID Connect's `email_verified` claim, or
   * GitHub's primary verified address; left out counts as not.
   */
  readonly emailVerified?: boolean;
  readonly name?: string;
}

/** What the protocol needs to know of a provider. */
export interface SsoEndpoint {
  readonly kind: SsoProviderKind;
  readonly issuer: string;
  readonly clientId: string;
  readonly clientSecret: string;
}

export interface SsoAuthorizationRequest {
  readonly redirectUri: string;
  readonly state: string;
  /** Null for GitHub, which has no ID token. */
  readonly nonce: string | null;
  /** The PKCE S256 challenge of the flow's code verifier. */
  readonly codeChallenge: string;
}

export interface SsoCallback {
  /** The redirect URI the flow started with; the callback's URL is rebuilt on it, never the Host. */
  readonly redirectUri: string;
  /** The callback's query as the provider sent it, such as `code`, `state` and `iss`. */
  readonly query: Readonly<Record<string, string>>;
  readonly expectedState: string;
  readonly expectedNonce: string | null;
  readonly codeVerifier: string;
}

/** Discovery at the issuer failed, or its document names another issuer. */
export class SsoDiscoveryFailedError extends Error {
  override readonly name = "SsoDiscoveryFailedError";
}

/** The provider refused or failed the exchange, or what it answered didn't check out. */
export class SsoExchangeFailedError extends Error {
  override readonly name = "SsoExchangeFailedError";
}

/**
 * OpenID Connect (Google and generic) and GitHub's OAuth 2: discovery, the authorization code with
 * PKCE S256, and the ID token's signature, issuer, audience, times and nonce.
 */
export interface SsoProtocol {
  /** Throws {@link SsoDiscoveryFailedError} unless discovery at `issuer` answers exactly it. */
  discover(issuer: string): Promise<void>;
  authorizationUrl(provider: SsoEndpoint, request: SsoAuthorizationRequest): Promise<URL>;
  /** Exchanges the code and checks what comes back; throws {@link SsoExchangeFailedError}. */
  exchange(provider: SsoEndpoint, callback: SsoCallback): Promise<SsoIdentity>;
}
