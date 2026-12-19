import {
  allowInsecureRequests,
  customFetch,
  discovery,
  enableNonRepudiationChecks,
  type Configuration,
  type ServerMetadata,
} from "openid-client";
import {
  SsoDiscoveryFailedError,
  SsoExchangeFailedError,
  type SsoAuthorizationRequest,
  type SsoCallback,
  type SsoEndpoint,
  type SsoIdentity,
} from "../../ports/sso-protocol.ts";
import {
  authorizationUrlOf,
  codeGrant,
  errorMessage,
  exchanging,
  isAllowedLoopbackHttp,
  type OpenidClientSupport,
} from "./openid-client-support.ts";
import type { SsoAdapter } from "./sso-adapter.ts";

const MINUTE_MS = 60 * 1000;

/** A discovery document is fetched again after this long, so a provider's new endpoints are used. */
const METADATA_LIFETIME_MS = 60 * MINUTE_MS;

const OIDC_SCOPES = "openid email profile";

/**
 * OpenID Connect at a discovered issuer, for Google and generic providers: discovery (cached per
 * issuer for an hour), the authorization code with PKCE S256, and the ID token's signature, issuer,
 * audience, times and nonce. The email counts as verified as the `email_verified` claim says.
 */
export class OidcAdapter implements SsoAdapter {
  /** Its ID token holds the flow's nonce. */
  readonly usesIdToken = true;
  readonly #support: OpenidClientSupport;
  readonly #metadata = new Map<
    string,
    { readonly metadata: ServerMetadata; readonly at: number }
  >();

  constructor(support: OpenidClientSupport) {
    this.#support = support;
  }

  async discover(issuer: string): Promise<void> {
    const metadata = await this.#discovered(issuer);
    this.#metadata.set(issuer, { metadata, at: this.#support.clock.now().getTime() });
  }

  async authorizationUrl(provider: SsoEndpoint, request: SsoAuthorizationRequest): Promise<URL> {
    return authorizationUrlOf(await this.#configurationOf(provider), OIDC_SCOPES, request);
  }

  exchange(provider: SsoEndpoint, callback: SsoCallback): Promise<SsoIdentity> {
    return exchanging(async () => {
      const tokens = await codeGrant(await this.#configurationOf(provider), callback, true);
      const claims = tokens.claims();
      if (claims === undefined)
        throw new SsoExchangeFailedError("The provider answered no ID token");
      return {
        issuer: provider.issuer,
        subject: claims.sub,
        ...(typeof claims["email"] === "string"
          ? { email: claims["email"], emailVerified: claims["email_verified"] === true }
          : {}),
        ...(typeof claims["name"] === "string" ? { name: claims["name"] } : {}),
      };
    });
  }

  async #discovered(issuer: string): Promise<ServerMetadata> {
    const insecure = this.#isLoopbackHttp(issuer);
    if (!insecure && !issuer.startsWith("https://")) {
      throw new SsoDiscoveryFailedError("An issuer is an https:// URL");
    }
    let metadata: ServerMetadata;
    try {
      const discovered = await discovery(new URL(issuer), "discovery", undefined, undefined, {
        [customFetch]: this.#support.fetch,
        timeout: this.#support.timeoutSeconds,
        ...(insecure ? { execute: [allowInsecureRequests] } : {}),
      });
      metadata = { ...discovered.serverMetadata() };
    } catch (error) {
      throw new SsoDiscoveryFailedError(`Discovery failed: ${errorMessage(error)}`, {
        cause: error,
      });
    }
    // openid-client compares normalised URLs; links match on the issuer as stored, so it is exact.
    if (metadata.issuer !== issuer) {
      throw new SsoDiscoveryFailedError("The discovery document names another issuer");
    }
    return metadata;
  }

  async #metadataOf(issuer: string): Promise<ServerMetadata> {
    const now = this.#support.clock.now().getTime();
    const cached = this.#metadata.get(issuer);
    if (cached !== undefined && now - cached.at < METADATA_LIFETIME_MS) return cached.metadata;
    try {
      const metadata = await this.#discovered(issuer);
      this.#metadata.set(issuer, { metadata, at: now });
      return metadata;
    } catch (error) {
      // A provider briefly out of reach keeps working on what it last published.
      if (cached !== undefined) return cached.metadata;
      throw error;
    }
  }

  async #configurationOf(provider: SsoEndpoint): Promise<Configuration> {
    const configuration = this.#support.configurationOf(
      await this.#metadataOf(provider.issuer),
      provider,
    );
    if (this.#isLoopbackHttp(provider.issuer)) allowInsecureRequests(configuration);
    // The token endpoint's TLS alone would do; the ID token's signature is checked too.
    enableNonRepudiationChecks(configuration);
    return configuration;
  }

  #isLoopbackHttp(issuer: string): boolean {
    return isAllowedLoopbackHttp(issuer, this.#support.allowLoopbackHttp);
  }
}
