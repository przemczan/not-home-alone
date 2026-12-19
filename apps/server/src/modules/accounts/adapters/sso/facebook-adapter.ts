import { createHmac } from "node:crypto";
import type { ServerMetadata } from "openid-client";
import { z } from "zod";
import { FACEBOOK_ISSUER } from "../../domain/sso.ts";
import {
  SsoExchangeFailedError,
  type SsoAuthorizationRequest,
  type SsoCallback,
  type SsoEndpoint,
  type SsoIdentity,
} from "../../ports/sso-protocol.ts";
import {
  authorizationUrlOf,
  codeGrant,
  exchanging,
  type OpenidClientSupport,
} from "./openid-client-support.ts";
import type { SsoAdapter } from "./sso-adapter.ts";

/** The Graph API version every call is pinned to, so Facebook's changes reach us only on purpose. */
export const FACEBOOK_GRAPH_VERSION = "v24.0";

/** Facebook Login is OAuth 2 without discovery: its endpoints are fixed. */
export const FACEBOOK_ENDPOINTS = {
  authorize: `https://www.facebook.com/${FACEBOOK_GRAPH_VERSION}/dialog/oauth`,
  token: `https://graph.facebook.com/${FACEBOOK_GRAPH_VERSION}/oauth/access_token`,
  me: `https://graph.facebook.com/${FACEBOOK_GRAPH_VERSION}/me`,
} as const;

const facebookMetadata: ServerMetadata = {
  issuer: FACEBOOK_ISSUER,
  authorization_endpoint: FACEBOOK_ENDPOINTS.authorize,
  token_endpoint: FACEBOOK_ENDPOINTS.token,
};

const FACEBOOK_SCOPES = "public_profile email";

const facebookUser = z.looseObject({
  id: z.string().regex(/^\d+$/),
  name: z.string().nullish(),
  email: z.string().nullish(),
});

/**
 * Facebook Login, plain OAuth 2 (docs/accounts-and-access/decisions/0029-facebook-and-microsoft-sign-in.md):
 * openid-client runs the code and PKCE exchange on its fixed endpoints, the app secret posted in
 * the body, then the Graph API names the account. Its subject is the app-scoped user id, so it
 * belongs to the provider's client ID. Facebook never says whether an email was confirmed, so it
 * never counts as verified.
 */
export class FacebookAdapter implements SsoAdapter {
  /** Facebook Login answers no ID token here for a nonce to be in. */
  readonly usesIdToken = false;
  readonly #support: OpenidClientSupport;

  constructor(support: OpenidClientSupport) {
    this.#support = support;
  }

  async authorizationUrl(provider: SsoEndpoint, request: SsoAuthorizationRequest): Promise<URL> {
    return authorizationUrlOf(
      this.#support.configurationOf(facebookMetadata, provider),
      FACEBOOK_SCOPES,
      request,
    );
  }

  exchange(provider: SsoEndpoint, callback: SsoCallback): Promise<SsoIdentity> {
    return exchanging(async () => {
      const configuration = this.#support.configurationOf(facebookMetadata, provider);
      const tokens = await codeGrant(configuration, callback, false);
      return this.#identity(tokens.access_token, provider.clientSecret);
    });
  }

  async #identity(accessToken: string, appSecret: string): Promise<SsoIdentity> {
    const url = new URL(FACEBOOK_ENDPOINTS.me);
    url.searchParams.set("fields", "id,name,email");
    url.searchParams.set("appsecret_proof", appSecretProof(accessToken, appSecret));
    const response = await this.#support.getWithToken(url.href, accessToken, {
      accept: "application/json",
    });
    if (!response.ok) {
      throw new SsoExchangeFailedError(`Facebook answered ${String(response.status)}`);
    }
    const user = facebookUser.parse(await response.json());
    return {
      issuer: FACEBOOK_ISSUER,
      subject: user.id,
      ...(user.email == null ? {} : { email: user.email, emailVerified: false }),
      ...(user.name == null ? {} : { name: user.name }),
    };
  }
}

/**
 * The proof that a Graph API call comes from the app's server: the HMAC-SHA256 of the access token
 * keyed by the app secret, in hex, as Facebook asks of server calls.
 */
export function appSecretProof(accessToken: string, appSecret: string): string {
  return createHmac("sha256", appSecret).update(accessToken).digest("hex");
}
