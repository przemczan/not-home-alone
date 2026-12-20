import {
  authorizationCodeGrant,
  buildAuthorizationUrl,
  clockSkew,
  Configuration,
  customFetch,
  type CustomFetch,
  type ServerMetadata,
} from "openid-client";
import type { Clock } from "../../ports/clock.ts";
import {
  SsoExchangeFailedError,
  type SsoAuthorizationRequest,
  type SsoCallback,
  type SsoEndpoint,
} from "../../ports/sso-protocol.ts";

/** What every SSO adapter is built from. */
export interface SsoAdapterOptions {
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
  /**
   * Where Apple's endpoints are (`APPLE_SIGN_IN_ORIGIN`): Apple's own when left out, or outside
   * production a local stub such as the e2e tests'.
   */
  readonly appleOrigin?: string;
}

/** The openid-client setup the adapters share: the app's clock, the fetch and the timeout. */
export class OpenidClientSupport {
  readonly clock: Clock;
  readonly allowLoopbackHttp: boolean;
  readonly fetch: CustomFetch;
  readonly timeoutMs: number;

  constructor(options: SsoAdapterOptions) {
    this.clock = options.clock;
    this.allowLoopbackHttp = options.allowLoopbackHttp;
    this.fetch = options.fetch ?? ((url, init) => fetch(url, { ...init, body: init.body ?? null }));
    this.timeoutMs = options.timeoutMs ?? 10_000;
  }

  /** The timeout as openid-client takes it, in seconds. */
  get timeoutSeconds(): number {
    return this.timeoutMs / 1000;
  }

  /** The client's metadata: its secret, and the app's clock for a token's times. */
  clientMetadata(provider: SsoEndpoint): { client_secret: string; [clockSkew]: number } {
    return {
      client_secret: provider.clientSecret,
      // A token's times are checked against the app's clock, not the process's.
      [clockSkew]: Math.round((this.clock.now().getTime() - Date.now()) / 1000),
    };
  }

  /** Calls of the configuration go through the fetch, each within the timeout. */
  configure(configuration: Configuration): Configuration {
    configuration[customFetch] = this.fetch;
    configuration.timeout = this.timeoutSeconds;
    return configuration;
  }

  /** A configuration on a provider's own metadata, such as fixed OAuth 2 endpoints. */
  configurationOf(metadata: ServerMetadata, provider: SsoEndpoint): Configuration {
    return this.configure(
      new Configuration(metadata, provider.clientId, this.clientMetadata(provider)),
    );
  }

  /** A GET with a bearer access token, within the timeout, never following a redirect. */
  getWithToken(
    url: string,
    accessToken: string,
    headers: Readonly<Record<string, string>> = {},
  ): ReturnType<CustomFetch> {
    return this.fetch(url, {
      method: "GET",
      headers: { ...headers, authorization: `Bearer ${accessToken}` },
      body: undefined,
      redirect: "manual",
      signal: AbortSignal.timeout(this.timeoutMs),
    });
  }
}

/**
 * The page the browser is sent to: the code flow with PKCE S256, and the nonce when there's one,
 * with any parameters of the provider's own, such as how it answers.
 */
export function authorizationUrlOf(
  configuration: Configuration,
  scope: string,
  request: SsoAuthorizationRequest,
  parameters: Readonly<Record<string, string>> = {},
): URL {
  return buildAuthorizationUrl(configuration, {
    ...parameters,
    redirect_uri: request.redirectUri,
    response_type: "code",
    scope,
    state: request.state,
    ...(request.nonce === null ? {} : { nonce: request.nonce }),
    code_challenge: request.codeChallenge,
    code_challenge_method: "S256",
  });
}

/**
 * Exchanges the callback's code with PKCE, checking its state, and with `idTokenExpected` the ID
 * token's signature, issuer, audience, times and nonce.
 */
export function codeGrant(
  configuration: Configuration,
  callback: SsoCallback,
  idTokenExpected: boolean,
): ReturnType<typeof authorizationCodeGrant> {
  return authorizationCodeGrant(configuration, callbackUrlOf(callback), {
    pkceCodeVerifier: callback.codeVerifier,
    expectedState: callback.expectedState,
    ...(callback.expectedNonce === null ? {} : { expectedNonce: callback.expectedNonce }),
    idTokenExpected,
  });
}

/** The callback's URL, built on the redirect URI and the parsed query, never the request's Host. */
function callbackUrlOf(callback: SsoCallback): URL {
  const url = new URL(callback.redirectUri);
  for (const name of ["code", "state", "iss", "error", "error_description"]) {
    const value = callback.query[name];
    if (value !== undefined) url.searchParams.set(name, value);
  }
  return url;
}

/** Runs an exchange, so whatever fails in it is {@link SsoExchangeFailedError}. */
export async function exchanging<T>(exchange: () => Promise<T>): Promise<T> {
  try {
    return await exchange();
  } catch (error) {
    if (error instanceof SsoExchangeFailedError) throw error;
    // The provider's own message never holds the code or a token; it says what failed.
    throw new SsoExchangeFailedError(errorMessage(error), { cause: error });
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** Whether the issuer is a loopback `http://` one that may be used. */
export function isAllowedLoopbackHttp(issuer: string, allowLoopbackHttp: boolean): boolean {
  if (!allowLoopbackHttp || !URL.canParse(issuer)) return false;
  const url = new URL(issuer);
  return url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname);
}
