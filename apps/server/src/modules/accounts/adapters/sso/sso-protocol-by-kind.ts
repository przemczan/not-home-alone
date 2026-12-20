import type { SsoProviderKind } from "../../domain/sso.ts";
import type {
  SsoAuthorizationRequest,
  SsoCallback,
  SsoEndpoint,
  SsoIdentity,
  SsoProtocol,
} from "../../ports/sso-protocol.ts";
import { AppleAdapter } from "./apple-adapter.ts";
import { FacebookAdapter } from "./facebook-adapter.ts";
import { GithubAdapter } from "./github-adapter.ts";
import { MicrosoftAdapter } from "./microsoft-adapter.ts";
import { OidcAdapter } from "./oidc-adapter.ts";
import { OpenidClientSupport, type SsoAdapterOptions } from "./openid-client-support.ts";
import type { SsoAdapter } from "./sso-adapter.ts";

/**
 * {@link SsoProtocol} by the provider's kind: OpenID Connect at a discovered issuer for Google and
 * generic providers, Microsoft's and Apple's OpenID Connect, and OAuth 2 with the provider's own
 * API for GitHub and Facebook. Only a generic provider's issuer is discovered when an admin gives it.
 */
export class SsoProtocolByKind implements SsoProtocol {
  readonly #oidc: OidcAdapter;
  readonly #adapters: Readonly<Record<SsoProviderKind, SsoAdapter>>;

  constructor(options: SsoAdapterOptions) {
    const support = new OpenidClientSupport(options);
    this.#oidc = new OidcAdapter(support);
    this.#adapters = {
      google: this.#oidc,
      oidc: this.#oidc,
      github: new GithubAdapter(support),
      facebook: new FacebookAdapter(support),
      microsoft: new MicrosoftAdapter(support),
      apple: new AppleAdapter(support, options.appleOrigin),
    };
  }

  usesIdToken(kind: SsoProviderKind): boolean {
    return this.#adapters[kind].usesIdToken;
  }

  discover(issuer: string): Promise<void> {
    return this.#oidc.discover(issuer);
  }

  authorizationUrl(provider: SsoEndpoint, request: SsoAuthorizationRequest): Promise<URL> {
    return this.#adapters[provider.kind].authorizationUrl(provider, request);
  }

  exchange(provider: SsoEndpoint, callback: SsoCallback): Promise<SsoIdentity> {
    return this.#adapters[provider.kind].exchange(provider, callback);
  }
}
