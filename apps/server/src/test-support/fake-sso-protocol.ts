import { createHash, randomBytes } from "node:crypto";
import {
  SsoDiscoveryFailedError,
  SsoExchangeFailedError,
  type SsoAuthorizationRequest,
  type SsoCallback,
  type SsoEndpoint,
  type SsoIdentity,
  type SsoProtocol,
  type SsoProviderKind,
} from "../modules/accounts/index.ts";

/** Who signs in at the fake provider: its subject, and an email for display. */
export interface FakeIdentity {
  readonly subject: string;
  readonly email?: string;
  /** Whether the provider marked the email verified; left out, it says nothing. */
  readonly emailVerified?: boolean;
  /** The provider's own issuer when left out. */
  readonly issuer?: string;
}

/** Where the fake provider's authorization page is. */
export const FAKE_AUTHORIZE_URL = "https://idp.example.test/authorize";

interface Issued {
  readonly state: string;
  readonly identity: FakeIdentity;
}

/**
 * An SSO protocol that reaches no provider: it answers authorization URLs, hands out a code for
 * whoever a test signs in as with {@link FakeSsoProtocol.authorize}, and exchanges each code once,
 * checking state, PKCE and nonce against the authorization request as a provider and openid-client
 * would.
 */
export class FakeSsoProtocol implements SsoProtocol {
  /** Issuers whose discovery fails. */
  readonly failingIssuers = new Set<string>();
  /** Every issuer discovery was asked of, in order. */
  readonly discovered: string[] = [];
  /** Everything secret the fake saw or handed out: client secrets, codes, tokens, verifiers. */
  readonly secrets = new Set<string>();
  readonly #requests = new Map<string, SsoAuthorizationRequest & { readonly clientId: string }>();
  readonly #codes = new Map<string, Issued>();

  usesIdToken(kind: SsoProviderKind): boolean {
    return kind !== "github" && kind !== "facebook";
  }

  async discover(issuer: string): Promise<void> {
    this.discovered.push(issuer);
    if (this.failingIssuers.has(issuer)) throw new SsoDiscoveryFailedError("Not found");
  }

  async authorizationUrl(provider: SsoEndpoint, request: SsoAuthorizationRequest): Promise<URL> {
    if (this.failingIssuers.has(provider.issuer)) throw new SsoDiscoveryFailedError("Not found");
    this.secrets.add(provider.clientSecret);
    this.secrets.add(request.state);
    if (request.nonce !== null) this.secrets.add(request.nonce);
    this.#requests.set(request.state, { ...request, clientId: provider.clientId });
    const url = new URL(FAKE_AUTHORIZE_URL);
    url.searchParams.set("client_id", provider.clientId);
    url.searchParams.set("redirect_uri", request.redirectUri);
    url.searchParams.set("state", request.state);
    if (request.nonce !== null) url.searchParams.set("nonce", request.nonce);
    url.searchParams.set("code_challenge", request.codeChallenge);
    url.searchParams.set("code_challenge_method", "S256");
    return url;
  }

  /** Signs `identity` in at the provider's page `url`: the query it sends the browser back with. */
  authorize(url: string, identity: FakeIdentity): { code: string; state: string } {
    const state = new URL(url).searchParams.get("state");
    if (state === null) throw new Error(`The authorization URL ${url} has no state`);
    const code = randomBytes(16).toString("base64url");
    this.secrets.add(code);
    this.#codes.set(code, { state, identity });
    return { code, state };
  }

  async exchange(provider: SsoEndpoint, callback: SsoCallback): Promise<SsoIdentity> {
    this.secrets.add(callback.codeVerifier);
    const code = callback.query["code"];
    const issued = code === undefined ? undefined : this.#codes.get(code);
    if (code !== undefined) this.#codes.delete(code);
    const request = issued === undefined ? undefined : this.#requests.get(issued.state);
    if (
      issued === undefined ||
      request === undefined ||
      callback.query["state"] !== callback.expectedState ||
      issued.state !== callback.expectedState ||
      request.nonce !== callback.expectedNonce ||
      request.redirectUri !== callback.redirectUri ||
      request.clientId !== provider.clientId ||
      s256(callback.codeVerifier) !== request.codeChallenge
    ) {
      throw new SsoExchangeFailedError("The fake provider refused the code");
    }
    // What a real exchange would hand out, which must never reach an audit entry either.
    this.secrets.add(`access-${code ?? ""}`);
    return {
      issuer: issued.identity.issuer ?? provider.issuer,
      subject: issued.identity.subject,
      ...(issued.identity.email === undefined ? {} : { email: issued.identity.email }),
      ...(issued.identity.emailVerified === undefined
        ? {}
        : { emailVerified: issued.identity.emailVerified }),
    };
  }
}

function s256(verifier: string): string {
  return createHash("sha256").update(verifier, "ascii").digest("base64url");
}
