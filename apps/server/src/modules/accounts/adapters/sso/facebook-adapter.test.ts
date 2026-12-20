import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { fakeProviderFetch } from "../../../../test-support/fake-provider-fetch.ts";
import { FACEBOOK_ISSUER } from "../../domain/sso.ts";
import { SsoExchangeFailedError } from "../../ports/sso-protocol.ts";
import { appSecretProof, FACEBOOK_ENDPOINTS, FacebookAdapter } from "./facebook-adapter.ts";
import { OpenidClientSupport } from "./openid-client-support.ts";

const REDIRECT_URI = "https://home.example.org/api/v1/sso/p1/callback";

const callback = {
  redirectUri: REDIRECT_URI,
  query: { code: "the-code", state: "the-state" },
  expectedState: "the-state",
  expectedNonce: null,
  codeVerifier: "v".repeat(43),
};

const facebook = {
  kind: "facebook",
  issuer: FACEBOOK_ISSUER,
  clientId: "fb-app",
  clientSecret: "fb-secret",
  appleKey: null,
} as const;

const PROOF = createHmac("sha256", "fb-secret").update("fb-token").digest("hex");
const ME = `${FACEBOOK_ENDPOINTS.me}?fields=id%2Cname%2Cemail&appsecret_proof=${PROOF}`;

function adapterOf(routes: Record<string, unknown>) {
  const { fetch, calls } = fakeProviderFetch(routes);
  const support = new OpenidClientSupport({
    clock: new FakeClock(),
    allowLoopbackHttp: false,
    fetch,
  });
  return { adapter: new FacebookAdapter(support), calls };
}

describe("FacebookAdapter", () => {
  it("pins one Graph API version on every endpoint", () => {
    expect(FACEBOOK_ENDPOINTS).toEqual({
      authorize: "https://www.facebook.com/v24.0/dialog/oauth",
      token: "https://graph.facebook.com/v24.0/oauth/access_token",
      me: "https://graph.facebook.com/v24.0/me",
    });
  });

  it("sends Facebook to its login dialog with its scopes, PKCE and no nonce", async () => {
    const { adapter, calls } = adapterOf({});

    const url = await adapter.authorizationUrl(facebook, {
      redirectUri: REDIRECT_URI,
      state: "the-state",
      nonce: null,
      codeChallenge: "the-challenge",
    });

    expect(adapter.usesIdToken).toBe(false);
    expect(`${url.origin}${url.pathname}`).toBe(FACEBOOK_ENDPOINTS.authorize);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "fb-app",
      redirect_uri: REDIRECT_URI,
      response_type: "code",
      scope: "public_profile email",
      state: "the-state",
      code_challenge: "the-challenge",
      code_challenge_method: "S256",
    });
    expect(calls).toEqual([]);
  });

  it("names the account by its app-scoped id, its email never confirmed, proving the app secret", async () => {
    const { adapter, calls } = adapterOf({
      [FACEBOOK_ENDPOINTS.token]: { access_token: "fb-token", token_type: "bearer" },
      [ME]: { id: "10220000000000042", name: "Ola Nowak", email: "ola@example.org" },
    });

    const identity = await adapter.exchange(facebook, callback);

    expect(identity).toEqual({
      issuer: "https://www.facebook.com",
      subject: "10220000000000042",
      email: "ola@example.org",
      emailVerified: false,
      name: "Ola Nowak",
    });
    expect(calls.map((call) => call.url)).toEqual([FACEBOOK_ENDPOINTS.token, ME]);
    const token = new URLSearchParams(calls[0]?.body);
    expect(Object.fromEntries(token)).toMatchObject({
      grant_type: "authorization_code",
      code: "the-code",
      code_verifier: "v".repeat(43),
      client_id: "fb-app",
      client_secret: "fb-secret",
      redirect_uri: REDIRECT_URI,
    });
    expect(calls[1]?.method).toBe("GET");
    expect(calls[1]?.headers["authorization"]).toBe("Bearer fb-token");
  });

  it("computes appsecret_proof as the HMAC-SHA256 of the access token keyed by the app secret", () => {
    expect(appSecretProof("fb-token", "fb-secret")).toBe(PROOF);
    expect(appSecretProof("fb-token", "fb-secret")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("leaves out an email or a name Facebook doesn't answer", async () => {
    const { adapter } = adapterOf({
      [FACEBOOK_ENDPOINTS.token]: { access_token: "fb-token", token_type: "bearer" },
      [ME]: { id: "42" },
    });

    expect(await adapter.exchange(facebook, callback)).toEqual({
      issuer: FACEBOOK_ISSUER,
      subject: "42",
    });
  });

  it("fails the exchange when the Graph API refuses or answers no id", async () => {
    const refused = adapterOf({
      [FACEBOOK_ENDPOINTS.token]: { access_token: "fb-token", token_type: "bearer" },
    });
    const noId = adapterOf({
      [FACEBOOK_ENDPOINTS.token]: { access_token: "fb-token", token_type: "bearer" },
      [ME]: { name: "Ola" },
    });

    for (const { adapter } of [refused, noId]) {
      await expect(adapter.exchange(facebook, callback)).rejects.toBeInstanceOf(
        SsoExchangeFailedError,
      );
    }
  });

  it("refuses a callback whose state isn't the flow's before calling Facebook", async () => {
    const { adapter, calls } = adapterOf({});

    await expect(
      adapter.exchange(facebook, { ...callback, query: { code: "c", state: "forged" } }),
    ).rejects.toBeInstanceOf(SsoExchangeFailedError);
    expect(calls).toEqual([]);
  });
});
