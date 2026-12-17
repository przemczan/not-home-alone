import { GITHUB_ISSUER } from "@nothomealone/contracts";
import {
  allowInsecureRequests,
  authorizationCodeGrant,
  buildAuthorizationUrl,
  clockSkew,
  Configuration,
  customFetch,
  discovery,
  enableNonRepudiationChecks,
  type CustomFetch,
  type ServerMetadata,
} from "openid-client";
import { z } from "zod";
import type { Clock } from "../../ports/clock.ts";
import {
  SsoDiscoveryFailedError,
  SsoExchangeFailedError,
  type SsoEndpoint,
  type SsoIdentity,
  type SsoProtocol,
} from "../../ports/sso-protocol.ts";

const MINUTE_MS = 60 * 1000;

/** GitHub is OAuth 2 without discovery: its endpoints are fixed. */
export const GITHUB_ENDPOINTS = {
  authorize: "https://github.com/login/oauth/authorize",
  token: "https://github.com/login/oauth/access_token",
  user: "https://api.github.com/user",
  emails: "https://api.github.com/user/emails",
} as const;

const githubMetadata: ServerMetadata = {
  issuer: GITHUB_ISSUER,
  authorization_endpoint: GITHUB_ENDPOINTS.authorize,
  token_endpoint: GITHUB_ENDPOINTS.token,
};

/** The scopes asked of a provider: GitHub's account and emails, or OpenID Connect's. */
export function scopesOf(kind: SsoEndpoint["kind"]): string {
  return kind === "github" ? "read:user user:email" : "openid email profile";
}

/** A discovery document is fetched again after this long, so a provider's new endpoints are used. */
const METADATA_LIFETIME_MS = 60 * MINUTE_MS;

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

const githubUser = z.looseObject({
  id: z.int().positive(),
  login: z.string(),
  name: z.string().nullish(),
  email: z.string().nullish(),
});

const githubEmails = z.array(
  z.looseObject({ email: z.string(), primary: z.boolean(), verified: z.boolean() }),
);

export interface OpenidClientSsoProtocolOptions {
  readonly clock: Clock;
  /**
   * Whether a loopback `http://` issuer may be used, such as a local test provider: outside
   * production only.
   */
  readonly allowLoopbackHttp: boolean;
  /** Every outbound call goes through it; the platform's `fetch` when left out. */
  readonly fetch?: CustomFetch;
  /** How long one call to a provider may take; 10 seconds when left out. */
  readonly timeoutMs?: number;
}

/**
 * {@link SsoProtocol} with openid-client: OpenID Connect discovery (cached per issuer for an hour),
 * the authorization code with PKCE S256, and the ID token's signature, issuer, audience, times and
 * nonce. GitHub is plain OAuth 2: the same library runs the code and PKCE exchange on its fixed
 * endpoints, then its REST API names the account; its subject is the account's numeric id.
 */
export class OpenidClientSsoProtocol implements SsoProtocol {
  readonly #clock: Clock;
  readonly #allowLoopbackHttp: boolean;
  readonly #fetch: CustomFetch;
  readonly #timeoutMs: number;
  readonly #metadata = new Map<
    string,
    { readonly metadata: ServerMetadata; readonly at: number }
  >();

  constructor(options: OpenidClientSsoProtocolOptions) {
    this.#clock = options.clock;
    this.#allowLoopbackHttp = options.allowLoopbackHttp;
    this.#fetch =
      options.fetch ?? ((url, init) => fetch(url, { ...init, body: init.body ?? null }));
    this.#timeoutMs = options.timeoutMs ?? 10_000;
  }

  async discover(issuer: string): Promise<void> {
    const metadata = await this.#discovered(issuer);
    this.#metadata.set(issuer, { metadata, at: this.#clock.now().getTime() });
  }

  async authorizationUrl(
    provider: SsoEndpoint,
    request: Parameters<SsoProtocol["authorizationUrl"]>[1],
  ): Promise<URL> {
    return buildAuthorizationUrl(await this.#configurationOf(provider), {
      redirect_uri: request.redirectUri,
      response_type: "code",
      scope: scopesOf(provider.kind),
      state: request.state,
      ...(request.nonce === null ? {} : { nonce: request.nonce }),
      code_challenge: request.codeChallenge,
      code_challenge_method: "S256",
    });
  }

  async exchange(
    provider: SsoEndpoint,
    callback: Parameters<SsoProtocol["exchange"]>[1],
  ): Promise<SsoIdentity> {
    try {
      // Built on the redirect URI and the parsed query, never the request's Host.
      const currentUrl = new URL(callback.redirectUri);
      for (const name of ["code", "state", "iss", "error", "error_description"]) {
        const value = callback.query[name];
        if (value !== undefined) currentUrl.searchParams.set(name, value);
      }
      const configuration = await this.#configurationOf(provider);
      const tokens = await authorizationCodeGrant(configuration, currentUrl, {
        pkceCodeVerifier: callback.codeVerifier,
        expectedState: callback.expectedState,
        ...(callback.expectedNonce === null ? {} : { expectedNonce: callback.expectedNonce }),
        idTokenExpected: provider.kind !== "github",
      });
      if (provider.kind === "github") return await this.#githubIdentity(tokens.access_token);
      const claims = tokens.claims();
      if (claims === undefined) throw new Error("The provider answered no ID token");
      return {
        issuer: provider.issuer,
        subject: claims.sub,
        ...(typeof claims["email"] === "string"
          ? { email: claims["email"], emailVerified: claims["email_verified"] === true }
          : {}),
        ...(typeof claims["name"] === "string" ? { name: claims["name"] } : {}),
      };
    } catch (error) {
      if (error instanceof SsoExchangeFailedError) throw error;
      // The provider's own message never holds the code or a token; it says what failed.
      throw new SsoExchangeFailedError(errorMessage(error), { cause: error });
    }
  }

  async #discovered(issuer: string): Promise<ServerMetadata> {
    const insecure = this.#isLoopbackHttp(issuer);
    if (!insecure && !issuer.startsWith("https://")) {
      throw new SsoDiscoveryFailedError("An issuer is an https:// URL");
    }
    let metadata: ServerMetadata;
    try {
      const discovered = await discovery(new URL(issuer), "discovery", undefined, undefined, {
        [customFetch]: this.#fetch,
        timeout: this.#timeoutMs / 1000,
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

  async #metadataOf(provider: SsoEndpoint): Promise<ServerMetadata> {
    if (provider.kind === "github") return githubMetadata;
    const now = this.#clock.now().getTime();
    const cached = this.#metadata.get(provider.issuer);
    if (cached !== undefined && now - cached.at < METADATA_LIFETIME_MS) return cached.metadata;
    try {
      const metadata = await this.#discovered(provider.issuer);
      this.#metadata.set(provider.issuer, { metadata, at: now });
      return metadata;
    } catch (error) {
      // A provider briefly out of reach keeps working on what it last published.
      if (cached !== undefined) return cached.metadata;
      throw error;
    }
  }

  async #configurationOf(provider: SsoEndpoint): Promise<Configuration> {
    const configuration = new Configuration(await this.#metadataOf(provider), provider.clientId, {
      client_secret: provider.clientSecret,
      // The ID token's times are checked against the app's clock, not the process's.
      [clockSkew]: Math.round((this.#clock.now().getTime() - Date.now()) / 1000),
    });
    configuration[customFetch] = this.#fetch;
    configuration.timeout = this.#timeoutMs / 1000;
    if (provider.kind !== "github" && this.#isLoopbackHttp(provider.issuer)) {
      allowInsecureRequests(configuration);
    }
    // The token endpoint's TLS alone would do for OIDC; the ID token's signature is checked too.
    if (provider.kind !== "github") enableNonRepudiationChecks(configuration);
    return configuration;
  }

  async #githubIdentity(accessToken: string): Promise<SsoIdentity> {
    const response = await this.#githubGet(GITHUB_ENDPOINTS.user, accessToken);
    if (!response.ok)
      throw new SsoExchangeFailedError(`GitHub answered ${String(response.status)}`);
    const user = githubUser.parse(await response.json());
    const primary = await this.#githubPrimaryEmail(accessToken);
    const email =
      primary ?? (user.email == null ? undefined : { address: user.email, verified: false });
    return {
      issuer: GITHUB_ISSUER,
      subject: String(user.id),
      ...(email === undefined ? {} : { email: email.address, emailVerified: email.verified }),
      name: user.name ?? user.login,
    };
  }

  /**
   * The account's primary email, as `/user/emails` lists it, and whether GitHub verified it
   * (docs/accounts-and-access/decisions/0027-confirmed-email.md). Undefined when GitHub doesn't
   * answer it, so the sign-in goes on with the profile's email, counted unverified.
   */
  async #githubPrimaryEmail(
    accessToken: string,
  ): Promise<{ readonly address: string; readonly verified: boolean } | undefined> {
    try {
      const response = await this.#githubGet(GITHUB_ENDPOINTS.emails, accessToken);
      if (!response.ok) return undefined;
      const primary = githubEmails.parse(await response.json()).find((each) => each.primary);
      return primary === undefined
        ? undefined
        : { address: primary.email, verified: primary.verified };
    } catch {
      return undefined;
    }
  }

  #githubGet(url: string, accessToken: string): ReturnType<CustomFetch> {
    return this.#fetch(url, {
      method: "GET",
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${accessToken}`,
        "user-agent": "NotHomeAlone",
        "x-github-api-version": "2022-11-28",
      },
      body: undefined,
      redirect: "manual",
      signal: AbortSignal.timeout(this.#timeoutMs),
    });
  }

  #isLoopbackHttp(issuer: string): boolean {
    if (!this.#allowLoopbackHttp || !URL.canParse(issuer)) return false;
    const url = new URL(issuer);
    return url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname);
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
