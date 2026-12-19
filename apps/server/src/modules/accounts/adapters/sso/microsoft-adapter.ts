import {
  customFetch,
  discovery,
  enableNonRepudiationChecks,
  type Configuration,
  type IDToken,
} from "openid-client";
import {
  MICROSOFT_CONSUMERS_TENANT_ID,
  MICROSOFT_TENANT_ISSUER_TEMPLATE,
  microsoftAccountsOf,
  microsoftTenantIssuer,
  type MicrosoftAccounts,
} from "../../domain/sso.ts";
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
  type OpenidClientSupport,
} from "./openid-client-support.ts";
import type { SsoAdapter } from "./sso-adapter.ts";

const MICROSOFT_LOGIN = "https://login.microsoftonline.com";

const MICROSOFT_SCOPES = "openid email profile";

/**
 * Where a provider's accounts sign in: personal accounts at `consumers`, every tenant's at
 * `common`, and one organisation's at its own tenant.
 */
export function microsoftAuthorityOf(accounts: MicrosoftAccounts): string {
  if (accounts.choice === "personal") return `${MICROSOFT_LOGIN}/consumers/v2.0`;
  if (accounts.choice === "personal-and-work-or-school") return `${MICROSOFT_LOGIN}/common/v2.0`;
  if (accounts.tenantId === null) throw new Error("One organisation needs its tenant ID");
  return `${MICROSOFT_LOGIN}/${accounts.tenantId}/v2.0`;
}

/**
 * Microsoft, OpenID Connect at the authority the provider's issuer stands for
 * (docs/accounts-and-access/decisions/0029-facebook-and-microsoft-sign-in.md): discovery, the
 * authorization code with PKCE S256, and the ID token's signature, issuer, audience, times and
 * nonce. Discovery is run for each step, as only the configuration it answers lets openid-client
 * check a `common` token's issuer against its own tenant; the adapter checks the issuer again
 * itself. Its subject is scoped to the provider's client ID.
 */
export class MicrosoftAdapter implements SsoAdapter {
  /** Its ID token holds the flow's nonce. */
  readonly usesIdToken = true;
  readonly #support: OpenidClientSupport;

  constructor(support: OpenidClientSupport) {
    this.#support = support;
  }

  async authorizationUrl(provider: SsoEndpoint, request: SsoAuthorizationRequest): Promise<URL> {
    return authorizationUrlOf(await this.#configurationOf(provider), MICROSOFT_SCOPES, request);
  }

  exchange(provider: SsoEndpoint, callback: SsoCallback): Promise<SsoIdentity> {
    return exchanging(async () => {
      const tokens = await codeGrant(await this.#configurationOf(provider), callback, true);
      const claims = tokens.claims();
      if (claims === undefined) throw new SsoExchangeFailedError("Microsoft answered no ID token");
      const issuer = checkedIssuer(provider.issuer, claims);
      return {
        issuer,
        subject: claims.sub,
        ...(typeof claims["email"] === "string"
          ? { email: claims["email"], emailVerified: isEmailVerified(claims) }
          : {}),
        ...(typeof claims["name"] === "string" ? { name: claims["name"] } : {}),
      };
    });
  }

  async #configurationOf(provider: SsoEndpoint): Promise<Configuration> {
    const accounts = microsoftAccountsOf(provider.issuer);
    if (accounts === null) {
      throw new SsoDiscoveryFailedError("The provider's issuer isn't a Microsoft one");
    }
    let configuration: Configuration;
    try {
      // openid-client knows Microsoft's discovery: a `common` document names the issuer with
      // `{tenantid}` in it, and a token's issuer is checked with its own `tid` filled in. That
      // takes this very configuration; one rebuilt from its metadata would lose it.
      configuration = await discovery(
        new URL(microsoftAuthorityOf(accounts)),
        provider.clientId,
        this.#support.clientMetadata(provider),
        undefined,
        { [customFetch]: this.#support.fetch, timeout: this.#support.timeoutSeconds },
      );
    } catch (error) {
      throw new SsoDiscoveryFailedError(`Discovery failed: ${errorMessage(error)}`, {
        cause: error,
      });
    }
    // openid-client takes any issuer of Microsoft's; it must be exactly the provider's.
    if (configuration.serverMetadata().issuer !== provider.issuer) {
      throw new SsoDiscoveryFailedError("The discovery document names another issuer");
    }
    this.#support.configure(configuration);
    enableNonRepudiationChecks(configuration);
    return configuration;
  }
}

/**
 * The token's issuer, once it is the provider's: exactly its own, or for a provider open to every
 * tenant, the template with the token's own `tid` filled in. An issuer of the template's shape
 * alone is never enough, as any tenant can sign tokens for its own issuer.
 */
function checkedIssuer(providerIssuer: string, claims: IDToken): string {
  const tid = claims["tid"];
  const expected =
    providerIssuer === MICROSOFT_TENANT_ISSUER_TEMPLATE
      ? typeof tid === "string" && tid !== ""
        ? microsoftTenantIssuer(tid)
        : null
      : providerIssuer;
  if (expected === null || claims.iss !== expected) {
    throw new SsoExchangeFailedError("The ID token's issuer isn't the provider's");
  }
  return claims.iss;
}

/**
 * Whether Microsoft vouches for the email (0029): a personal account's always, a work or school
 * account's only when its tenant says the email's domain is its own (`xms_edov`).
 */
function isEmailVerified(claims: IDToken): boolean {
  return claims["tid"] === MICROSOFT_CONSUMERS_TENANT_ID || claims["xms_edov"] === true;
}
