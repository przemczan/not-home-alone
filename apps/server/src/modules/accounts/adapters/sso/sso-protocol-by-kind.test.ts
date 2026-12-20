import { describe, expect, it } from "vitest";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { fakeProviderFetch } from "../../../../test-support/fake-provider-fetch.ts";
import {
  APPLE_ISSUER,
  FACEBOOK_ISSUER,
  GITHUB_ISSUER,
  GOOGLE_ISSUER,
  microsoftIssuerOf,
} from "../../domain/sso.ts";
import { FACEBOOK_ENDPOINTS } from "./facebook-adapter.ts";
import { GITHUB_ENDPOINTS } from "./github-adapter.ts";
import { SsoProtocolByKind } from "./sso-protocol-by-kind.ts";

const LOGIN = "https://login.microsoftonline.com";

function discoveryOf(issuer: string, at = issuer): Record<string, unknown> {
  return {
    [`${at}/.well-known/openid-configuration`]: {
      issuer,
      authorization_endpoint: `${at}/authorize`,
      token_endpoint: `${at}/token`,
      jwks_uri: `${at}/jwks`,
    },
  };
}

const request = {
  redirectUri: "https://home.example.org/cb",
  state: "s",
  nonce: null,
  codeChallenge: "c",
};

describe("SsoProtocolByKind", () => {
  const { fetch, calls } = fakeProviderFetch({
    ...discoveryOf(GOOGLE_ISSUER),
    ...discoveryOf("https://id.example.org"),
    ...discoveryOf(
      microsoftIssuerOf({ choice: "personal", tenantId: null }),
      `${LOGIN}/consumers/v2.0`,
    ),
  });
  const sso = new SsoProtocolByKind({ clock: new FakeClock(), allowLoopbackHttp: false, fetch });

  it("sends a nonce only to the kinds with an ID token", () => {
    expect(sso.usesIdToken("google")).toBe(true);
    expect(sso.usesIdToken("oidc")).toBe(true);
    expect(sso.usesIdToken("microsoft")).toBe(true);
    expect(sso.usesIdToken("apple")).toBe(true);
    expect(sso.usesIdToken("github")).toBe(false);
    expect(sso.usesIdToken("facebook")).toBe(false);
  });

  const pageOf = async (
    kind: "google" | "oidc" | "github" | "facebook" | "microsoft" | "apple",
    issuer: string,
  ) => {
    const url = await sso.authorizationUrl(
      { kind, issuer, clientId: "c", clientSecret: "s", appleKey: null },
      request,
    );
    return `${url.origin}${url.pathname}`;
  };

  it("picks each kind's own endpoints", async () => {
    expect(await pageOf("google", GOOGLE_ISSUER)).toBe(`${GOOGLE_ISSUER}/authorize`);
    expect(await pageOf("oidc", "https://id.example.org")).toBe("https://id.example.org/authorize");
    expect(await pageOf("github", GITHUB_ISSUER)).toBe(GITHUB_ENDPOINTS.authorize);
    expect(await pageOf("facebook", FACEBOOK_ISSUER)).toBe(FACEBOOK_ENDPOINTS.authorize);
    expect(
      await pageOf("microsoft", microsoftIssuerOf({ choice: "personal", tenantId: null })),
    ).toBe(`${LOGIN}/consumers/v2.0/authorize`);
    expect(await pageOf("apple", APPLE_ISSUER)).toBe("https://appleid.apple.com/auth/authorize");
  });

  it("discovers a generic issuer at OpenID Connect discovery", async () => {
    calls.length = 0;

    await sso.discover("https://id.example.org");

    expect(calls.map((call) => call.url)).toEqual([
      "https://id.example.org/.well-known/openid-configuration",
    ]);
  });
});
