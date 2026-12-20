import { importPKCS8, SignJWT } from "jose";
import {
  allowInsecureRequests,
  enableNonRepudiationChecks,
  type Configuration,
  type IDToken,
  type ServerMetadata,
} from "openid-client";
import { z } from "zod";
import { APPLE_ISSUER } from "../../domain/sso.ts";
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
  isAllowedLoopbackHttp,
  type OpenidClientSupport,
} from "./openid-client-support.ts";
import type { SsoAdapter } from "./sso-adapter.ts";

/** Where Apple's endpoints are, unless a test points the adapter elsewhere. */
export const APPLE_ORIGIN = "https://appleid.apple.com";

const APPLE_SCOPES = "openid email name";

/** How long a client secret the server signs lasts: one exchange's worth. */
const CLIENT_SECRET_LIFETIME_SECONDS = 5 * 60;

/** Apple's `user` form field, posted on a first sign-in only. */
const appleUser = z.looseObject({
  name: z
    .looseObject({ firstName: z.string().nullish(), lastName: z.string().nullish() })
    .nullish(),
});

/**
 * Sign in with Apple, OpenID Connect on Apple's fixed endpoints
 * (docs/accounts-and-access/decisions/0030-apple-sign-in.md): the authorization code with PKCE S256
 * and a nonce, answered with `response_mode=form_post` as Apple asks of the `name` and `email`
 * scopes, and the ID token's signature, issuer, audience, times and nonce. The client secret is a
 * short-lived ES256 JWT the server signs with the provider's key. Its subject belongs to the
 * developer team. A private relay email is Apple's own, so it counts as verified (0027).
 */
export class AppleAdapter implements SsoAdapter {
  /** Its ID token holds the flow's nonce. */
  readonly usesIdToken = true;
  readonly #support: OpenidClientSupport;
  readonly #origin: string;
  readonly #metadata: ServerMetadata;

  constructor(support: OpenidClientSupport, origin: string = APPLE_ORIGIN) {
    this.#support = support;
    this.#origin = origin;
    this.#metadata = {
      issuer: APPLE_ISSUER,
      authorization_endpoint: `${origin}/auth/authorize`,
      token_endpoint: `${origin}/auth/token`,
      jwks_uri: `${origin}/auth/keys`,
    };
  }

  async authorizationUrl(provider: SsoEndpoint, request: SsoAuthorizationRequest): Promise<URL> {
    // The authorization URL needs no client secret.
    const configuration = this.#configurationOf({ ...provider, clientSecret: "" });
    return authorizationUrlOf(configuration, APPLE_SCOPES, request, {
      response_mode: "form_post",
    });
  }

  exchange(provider: SsoEndpoint, callback: SsoCallback): Promise<SsoIdentity> {
    return exchanging(async () => {
      const clientSecret = await this.clientSecretOf(provider);
      const configuration = this.#configurationOf({ ...provider, clientSecret });
      const tokens = await codeGrant(configuration, callback, true);
      const claims = tokens.claims();
      if (claims === undefined) throw new SsoExchangeFailedError("Apple answered no ID token");
      const name = nameOf(callback.query["user"]);
      return {
        issuer: APPLE_ISSUER,
        subject: claims.sub,
        ...(typeof claims["email"] === "string"
          ? { email: claims["email"], emailVerified: isEmailVerified(claims) }
          : {}),
        ...(name === null ? {} : { name }),
      };
    });
  }

  /**
   * The client secret Apple takes: a JWT of the team for the Services ID, signed ES256 with the
   * provider's key and lasting 5 minutes.
   */
  async clientSecretOf(provider: SsoEndpoint): Promise<string> {
    if (provider.appleKey === null) {
      throw new SsoExchangeFailedError("The Apple provider has no team and key");
    }
    const key = await importPKCS8(provider.clientSecret, "ES256");
    const now = Math.floor(this.#support.clock.now().getTime() / 1000);
    return new SignJWT({})
      .setProtectedHeader({ alg: "ES256", kid: provider.appleKey.keyId })
      .setIssuer(provider.appleKey.teamId)
      .setSubject(provider.clientId)
      .setAudience(APPLE_ISSUER)
      .setIssuedAt(now)
      .setExpirationTime(now + CLIENT_SECRET_LIFETIME_SECONDS)
      .sign(key);
  }

  #configurationOf(provider: SsoEndpoint): Configuration {
    const configuration = this.#support.configurationOf(this.#metadata, provider);
    if (isAllowedLoopbackHttp(this.#origin, this.#support.allowLoopbackHttp)) {
      allowInsecureRequests(configuration);
    }
    // The token endpoint's TLS alone would do; the ID token's signature is checked too.
    enableNonRepudiationChecks(configuration);
    return configuration;
  }
}

/** Apple sends its boolean claims as booleans or as the strings "true" and "false". */
function isTrue(value: unknown): boolean {
  return value === true || value === "true";
}

/** Whether Apple vouches for the email: one it verified, or its own private relay address. */
function isEmailVerified(claims: IDToken): boolean {
  return isTrue(claims["email_verified"]) || isTrue(claims["is_private_email"]);
}

/** The name Apple's `user` field gives, first then last; null when there's none to read. */
export function nameOf(user: string | undefined): string | null {
  if (user === undefined) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(user);
  } catch {
    return null;
  }
  const result = appleUser.safeParse(parsed);
  if (!result.success || result.data.name == null) return null;
  const { firstName, lastName } = result.data.name;
  const name = [firstName, lastName]
    .map((part) => part?.trim() ?? "")
    .filter((part) => part !== "")
    .join(" ");
  return name === "" ? null : name;
}
