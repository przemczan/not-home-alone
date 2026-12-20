import { describe, expect, it } from "vitest";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { fakeProviderFetch } from "../../../../test-support/fake-provider-fetch.ts";
import { SsoExchangeFailedError } from "../../ports/sso-protocol.ts";
import { GITHUB_ENDPOINTS, GithubAdapter } from "./github-adapter.ts";
import { OpenidClientSupport } from "./openid-client-support.ts";

const REDIRECT_URI = "https://home.example.org/api/v1/sso/p1/callback";

/** A GitHub callback whose state is the flow's. */
const callback = {
  redirectUri: REDIRECT_URI,
  query: { code: "the-code", state: "the-state" },
  expectedState: "the-state",
  expectedNonce: null,
  codeVerifier: "v".repeat(43),
};

const github = {
  kind: "github",
  issuer: "https://github.com",
  clientId: "gh-client",
  clientSecret: "gh-secret",
  appleKey: null,
} as const;

function adapterOf(routes: Record<string, unknown>) {
  const { fetch, calls } = fakeProviderFetch(routes);
  const support = new OpenidClientSupport({
    clock: new FakeClock(),
    allowLoopbackHttp: false,
    fetch,
  });
  return { adapter: new GithubAdapter(support), calls };
}

describe("GithubAdapter", () => {
  it("sends GitHub to its fixed page with its scopes, PKCE and no nonce, discovering nothing", async () => {
    const { adapter, calls } = adapterOf({});

    const url = await adapter.authorizationUrl(github, {
      redirectUri: REDIRECT_URI,
      state: "the-state",
      nonce: null,
      codeChallenge: "the-challenge",
    });

    expect(adapter.usesIdToken).toBe(false);
    expect(`${url.origin}${url.pathname}`).toBe(GITHUB_ENDPOINTS.authorize);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "gh-client",
      redirect_uri: REDIRECT_URI,
      response_type: "code",
      scope: "read:user user:email",
      state: "the-state",
      code_challenge: "the-challenge",
      code_challenge_method: "S256",
    });
    expect(calls).toEqual([]);
  });

  it("names a GitHub account by its numeric id, with its primary email and whether it's verified", async () => {
    const { adapter, calls } = adapterOf({
      [GITHUB_ENDPOINTS.token]: { access_token: "gh-token", token_type: "bearer" },
      [GITHUB_ENDPOINTS.user]: { id: 4242, login: "kid", name: null, email: "public@example.org" },
      [GITHUB_ENDPOINTS.emails]: [
        { email: "old@example.org", primary: false, verified: true },
        { email: "kid@example.org", primary: true, verified: true },
      ],
    });

    const identity = await adapter.exchange(github, callback);

    expect(identity).toEqual({
      issuer: "https://github.com",
      subject: "4242",
      email: "kid@example.org",
      emailVerified: true,
      name: "kid",
    });
    expect(calls.map((call) => call.url)).toEqual([
      GITHUB_ENDPOINTS.token,
      GITHUB_ENDPOINTS.user,
      GITHUB_ENDPOINTS.emails,
    ]);
    expect(calls[0]?.body).toContain("code_verifier=" + "v".repeat(43));
    expect(calls[1]?.headers["authorization"]).toBe("Bearer gh-token");
  });

  it("takes GitHub's primary email unverified when GitHub says so", async () => {
    const { adapter } = adapterOf({
      [GITHUB_ENDPOINTS.token]: { access_token: "gh-token", token_type: "bearer" },
      [GITHUB_ENDPOINTS.user]: { id: 4242, login: "kid", name: "Kid", email: null },
      [GITHUB_ENDPOINTS.emails]: [{ email: "kid@example.org", primary: true, verified: false }],
    });

    expect(await adapter.exchange(github, callback)).toMatchObject({
      email: "kid@example.org",
      emailVerified: false,
      name: "Kid",
    });
  });

  it("falls back to the profile's email, unverified, when GitHub's email list fails", async () => {
    const failing = adapterOf({
      [GITHUB_ENDPOINTS.token]: { access_token: "gh-token", token_type: "bearer" },
      [GITHUB_ENDPOINTS.user]: { id: 4242, login: "kid", name: null, email: "kid@example.org" },
    });
    const unreadable = adapterOf({
      [GITHUB_ENDPOINTS.token]: { access_token: "gh-token", token_type: "bearer" },
      [GITHUB_ENDPOINTS.user]: { id: 4242, login: "kid", name: null, email: "kid@example.org" },
      [GITHUB_ENDPOINTS.emails]: { message: "not a list" },
    });
    const noEmail = adapterOf({
      [GITHUB_ENDPOINTS.token]: { access_token: "gh-token", token_type: "bearer" },
      [GITHUB_ENDPOINTS.user]: { id: 4242, login: "kid", name: null, email: null },
    });

    for (const { adapter } of [failing, unreadable]) {
      expect(await adapter.exchange(github, callback)).toEqual({
        issuer: "https://github.com",
        subject: "4242",
        email: "kid@example.org",
        emailVerified: false,
        name: "kid",
      });
    }
    expect(await noEmail.adapter.exchange(github, callback)).toEqual({
      issuer: "https://github.com",
      subject: "4242",
      name: "kid",
    });
  });

  it("refuses a callback whose state isn't the flow's before calling GitHub", async () => {
    const { adapter, calls } = adapterOf({});

    await expect(
      adapter.exchange(github, { ...callback, query: { code: "the-code", state: "forged" } }),
    ).rejects.toBeInstanceOf(SsoExchangeFailedError);
    expect(calls).toEqual([]);
  });

  it("fails the exchange when GitHub won't name the account", async () => {
    const { adapter } = adapterOf({
      [GITHUB_ENDPOINTS.token]: { access_token: "gh-token", token_type: "bearer" },
    });

    await expect(adapter.exchange(github, callback)).rejects.toBeInstanceOf(SsoExchangeFailedError);
  });
});
