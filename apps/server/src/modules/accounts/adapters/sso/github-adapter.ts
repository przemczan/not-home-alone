import type { ServerMetadata } from "openid-client";
import { z } from "zod";
import { GITHUB_ISSUER } from "../../domain/sso.ts";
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

/** The account and its emails. */
const GITHUB_SCOPES = "read:user user:email";

const githubUser = z.looseObject({
  id: z.int().positive(),
  login: z.string(),
  name: z.string().nullish(),
  email: z.string().nullish(),
});

const githubEmails = z.array(
  z.looseObject({ email: z.string(), primary: z.boolean(), verified: z.boolean() }),
);

/**
 * GitHub, plain OAuth 2: openid-client runs the code and PKCE exchange on its fixed endpoints, then
 * its REST API names the account; its subject is the account's numeric id.
 */
export class GithubAdapter implements SsoAdapter {
  /** GitHub answers no ID token for a nonce to be in. */
  readonly usesIdToken = false;
  readonly #support: OpenidClientSupport;

  constructor(support: OpenidClientSupport) {
    this.#support = support;
  }

  async authorizationUrl(provider: SsoEndpoint, request: SsoAuthorizationRequest): Promise<URL> {
    return authorizationUrlOf(
      this.#support.configurationOf(githubMetadata, provider),
      GITHUB_SCOPES,
      request,
    );
  }

  exchange(provider: SsoEndpoint, callback: SsoCallback): Promise<SsoIdentity> {
    return exchanging(async () => {
      const configuration = this.#support.configurationOf(githubMetadata, provider);
      const tokens = await codeGrant(configuration, callback, false);
      return this.#identity(tokens.access_token);
    });
  }

  async #identity(accessToken: string): Promise<SsoIdentity> {
    const response = await this.#get(GITHUB_ENDPOINTS.user, accessToken);
    if (!response.ok) {
      throw new SsoExchangeFailedError(`GitHub answered ${String(response.status)}`);
    }
    const user = githubUser.parse(await response.json());
    const primary = await this.#primaryEmail(accessToken);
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
  async #primaryEmail(
    accessToken: string,
  ): Promise<{ readonly address: string; readonly verified: boolean } | undefined> {
    try {
      const response = await this.#get(GITHUB_ENDPOINTS.emails, accessToken);
      if (!response.ok) return undefined;
      const primary = githubEmails.parse(await response.json()).find((each) => each.primary);
      return primary === undefined
        ? undefined
        : { address: primary.email, verified: primary.verified };
    } catch {
      return undefined;
    }
  }

  #get(url: string, accessToken: string): Promise<Response> {
    return this.#support.getWithToken(url, accessToken, {
      accept: "application/vnd.github+json",
      "user-agent": "NotHomeAlone",
      "x-github-api-version": "2022-11-28",
    });
  }
}
