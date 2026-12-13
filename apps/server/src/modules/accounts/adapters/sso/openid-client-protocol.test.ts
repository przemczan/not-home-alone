import type { CustomFetch } from "openid-client";
import { describe, expect, it } from "vitest";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { SsoDiscoveryFailedError, SsoExchangeFailedError } from "../../ports/sso-protocol.ts";
import { GITHUB_ENDPOINTS, OpenidClientSsoProtocol } from "./openid-client-protocol.ts";

const REDIRECT_URI = "https://home.example.org/api/v1/sso/p1/callback";

interface Call {
  readonly url: string;
  readonly method: string;
  readonly body: string | undefined;
}

/** A fetch that answers from `routes` by URL and records every call; nothing leaves the process. */
function fakeFetch(routes: Record<string, unknown>): { fetch: CustomFetch; calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    fetch: async (url, options) => {
      calls.push({
        url,
        method: options.method,
        body:
          options.body instanceof URLSearchParams || typeof options.body === "string"
            ? options.body.toString()
            : undefined,
      });
      if (!(url in routes)) return new Response("Not found", { status: 404 });
      return Response.json(routes[url]);
    },
  };
}

function protocol(
  routes: Record<string, unknown>,
  allowLoopbackHttp = false,
): { sso: OpenidClientSsoProtocol; calls: Call[] } {
  const { fetch, calls } = fakeFetch(routes);
  return {
    sso: new OpenidClientSsoProtocol({ clock: new FakeClock(), allowLoopbackHttp, fetch }),
    calls,
  };
}

function discoveryOf(issuer: string): Record<string, unknown> {
  return {
    [`${issuer}/.well-known/openid-configuration`]: {
      issuer,
      authorization_endpoint: `${issuer}/authorize`,
      token_endpoint: `${issuer}/token`,
      jwks_uri: `${issuer}/jwks`,
    },
  };
}

const github = {
  kind: "github",
  issuer: "https://github.com",
  clientId: "gh-client",
  clientSecret: "gh-secret",
} as const;

describe("OpenidClientSsoProtocol", () => {
  it("sends GitHub to its fixed page with its scopes, PKCE and no nonce, discovering nothing", async () => {
    const { sso, calls } = protocol({});

    const url = await sso.authorizationUrl(github, {
      redirectUri: REDIRECT_URI,
      state: "the-state",
      nonce: null,
      codeChallenge: "the-challenge",
    });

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

  it("names a GitHub account by its numeric id", async () => {
    const { sso, calls } = protocol({
      [GITHUB_ENDPOINTS.token]: { access_token: "gh-token", token_type: "bearer" },
      [GITHUB_ENDPOINTS.user]: { id: 4242, login: "kid", name: null, email: "kid@example.org" },
    });

    const identity = await sso.exchange(github, {
      redirectUri: REDIRECT_URI,
      query: { code: "the-code", state: "the-state" },
      expectedState: "the-state",
      expectedNonce: null,
      codeVerifier: "v".repeat(43),
    });

    expect(identity).toEqual({
      issuer: "https://github.com",
      subject: "4242",
      email: "kid@example.org",
      name: "kid",
    });
    expect(calls.map((call) => call.url)).toEqual([GITHUB_ENDPOINTS.token, GITHUB_ENDPOINTS.user]);
    expect(calls[0]?.body).toContain("code_verifier=" + "v".repeat(43));
  });

  it("refuses a callback whose state isn't the flow's before calling the provider", async () => {
    const { sso, calls } = protocol({});

    await expect(
      sso.exchange(github, {
        redirectUri: REDIRECT_URI,
        query: { code: "the-code", state: "forged" },
        expectedState: "the-state",
        expectedNonce: null,
        codeVerifier: "v".repeat(43),
      }),
    ).rejects.toBeInstanceOf(SsoExchangeFailedError);
    expect(calls).toEqual([]);
  });

  it("discovers an issuer that names itself exactly, and refuses one that names another", async () => {
    const { sso } = protocol({
      ...discoveryOf("https://id.example.org"),
      "https://other.example.org/.well-known/openid-configuration": {
        issuer: "https://elsewhere.example.org",
        authorization_endpoint: "https://elsewhere.example.org/authorize",
      },
    });

    await expect(sso.discover("https://id.example.org")).resolves.toBeUndefined();
    await expect(sso.discover("https://other.example.org")).rejects.toBeInstanceOf(
      SsoDiscoveryFailedError,
    );
    await expect(sso.discover("https://missing.example.org")).rejects.toBeInstanceOf(
      SsoDiscoveryFailedError,
    );
  });

  it("uses a loopback http:// issuer only when allowed", async () => {
    const issuer = "http://127.0.0.1:9400";
    const allowed = protocol(discoveryOf(issuer), true);
    const refused = protocol(discoveryOf(issuer), false);

    await expect(allowed.sso.discover(issuer)).resolves.toBeUndefined();
    const url = await allowed.sso.authorizationUrl(
      { kind: "oidc", issuer, clientId: "c", clientSecret: "s" },
      { redirectUri: REDIRECT_URI, state: "s1", nonce: "n1", codeChallenge: "c1" },
    );
    expect(url.href.startsWith(`${issuer}/authorize?`)).toBe(true);
    expect(url.searchParams.get("scope")).toBe("openid email profile");
    expect(url.searchParams.get("nonce")).toBe("n1");
    await expect(refused.sso.discover(issuer)).rejects.toBeInstanceOf(SsoDiscoveryFailedError);
    expect(refused.calls).toEqual([]);
  });

  it("discovers an issuer once for its authorization URLs", async () => {
    const issuer = "https://id.example.org";
    const { sso, calls } = protocol(discoveryOf(issuer));
    const provider = { kind: "oidc", issuer, clientId: "c", clientSecret: "s" } as const;
    const request = { redirectUri: REDIRECT_URI, state: "s", nonce: "n", codeChallenge: "c" };

    await sso.authorizationUrl(provider, request);
    await sso.authorizationUrl(provider, request);

    expect(calls).toHaveLength(1);
  });
});
