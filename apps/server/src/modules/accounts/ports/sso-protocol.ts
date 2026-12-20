import type { AppleKey, SsoProviderKind } from "../domain/sso.ts";

/**
 * The identity a provider vouched for. Only (issuer, subject) ever matches a sign-in; `email` and
 * `name` are for display, and a verified `email` may become the member's account email
 * (docs/accounts-and-access/decisions/0027-confirmed-email.md).
 */
export interface SsoIdentity {
  /**
   * The issuer that vouched for it: the provider's own, or for a Microsoft provider open to every
   * tenant, the tenant's issuer the token was checked against. Links store it as it is.
   */
  readonly issuer: string;
  readonly subject: string;
  readonly email?: string;
  /**
   * Whether `email` counts as verified for the provider, as each adapter decides it (0027, 0029):
   * OpenID Connect's `email_verified` claim, GitHub's primary verified address, never Facebook's,
   * and Microsoft's for personal accounts or `xms_edov`; left out counts as not.
   */
  readonly emailVerified?: boolean;
  readonly name?: string;
}

/** What the protocol needs to know of a provider. */
export interface SsoEndpoint {
  readonly kind: SsoProviderKind;
  readonly issuer: string;
  readonly clientId: string;
  /** The client secret, or for an Apple provider its key's private key (PEM). */
  readonly clientSecret: string;
  /** An Apple provider's team and key, which sign its client secret; null for the other kinds. */
  readonly appleKey: AppleKey | null;
}

export interface SsoAuthorizationRequest {
  readonly redirectUri: string;
  readonly state: string;
  /** Null for a provider with no ID token ({@link SsoProtocol.usesIdToken}). */
  readonly nonce: string | null;
  /** The PKCE S256 challenge of the flow's code verifier. */
  readonly codeChallenge: string;
}

export interface SsoCallback {
  /** The redirect URI the flow started with; the callback's URL is rebuilt on it, never the Host. */
  readonly redirectUri: string;
  /**
   * The callback's query as the provider sent it, such as `code`, `state` and `iss`, or the form a
   * provider posted, such as Apple's `code`, `state` and `user`.
   */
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
 * Signing in at a provider: OpenID Connect (Google, Microsoft and generic), and OAuth 2 with the
 * provider's own API for GitHub and Facebook. Discovery, the authorization code with PKCE S256, and
 * for an ID token its signature, issuer, audience, times and nonce.
 */
export interface SsoProtocol {
  /** Whether the kind's providers answer an ID token, so a flow sends a nonce for it to hold. */
  usesIdToken(kind: SsoProviderKind): boolean;
  /** Throws {@link SsoDiscoveryFailedError} unless discovery at `issuer` answers exactly it. */
  discover(issuer: string): Promise<void>;
  authorizationUrl(provider: SsoEndpoint, request: SsoAuthorizationRequest): Promise<URL>;
  /** Exchanges the code and checks what comes back; throws {@link SsoExchangeFailedError}. */
  exchange(provider: SsoEndpoint, callback: SsoCallback): Promise<SsoIdentity>;
}
