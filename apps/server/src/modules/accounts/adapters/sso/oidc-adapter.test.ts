import { describe, expect, it } from "vitest";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { fakeProviderFetch, idTokenSigner } from "../../../../test-support/fake-provider-fetch.ts";
import { SsoDiscoveryFailedError, SsoExchangeFailedError } from "../../ports/sso-protocol.ts";
import { OidcAdapter } from "./oidc-adapter.ts";
import { OpenidClientSupport } from "./openid-client-support.ts";

const REDIRECT_URI = "https://home.example.org/api/v1/sso/p1/callback";

const callback = {
  redirectUri: REDIRECT_URI,
  query: { code: "the-code", state: "the-state" },
  expectedState: "the-state",
  expectedNonce: "n",
  codeVerifier: "v".repeat(43),
};

function adapterOf(
  routes: Record<string, unknown>,
  options: { readonly allowLoopbackHttp?: boolean; readonly clock?: FakeClock } = {},
) {
  const { fetch, calls } = fakeProviderFetch(routes);
  const clock = options.clock ?? new FakeClock();
  const support = new OpenidClientSupport({
    clock,
    allowLoopbackHttp: options.allowLoopbackHttp ?? false,
    fetch,
  });
  return { adapter: new OidcAdapter(support), calls, clock };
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

/** Exchanges a code at `issuer` whose token endpoint answers an ID token of `claims`. */
async function exchangeWith(
  kind: "oidc" | "google",
  issuer: string,
  claims: Record<string, unknown>,
) {
  const clock = new FakeClock();
  const signer = await idTokenSigner(clock);
  const idToken = await signer.sign({
    iss: issuer,
    aud: "c",
    sub: "subject-1",
    nonce: "n",
    ...claims,
  });
  const { adapter, calls } = adapterOf(
    {
      ...discoveryOf(issuer),
      [`${issuer}/jwks`]: { keys: [signer.jwk] },
      [`${issuer}/token`]: { access_token: "at", token_type: "bearer", id_token: idToken },
    },
    { clock },
  );
  const identity = await adapter.exchange(
    { kind, issuer, clientId: "c", clientSecret: "s", appleKey: null },
    callback,
  );
  return { identity, calls };
}

describe("OidcAdapter", () => {
  it("answers an ID token's nonce", () => {
    expect(adapterOf({}).adapter.usesIdToken).toBe(true);
  });

  it("reads an OpenID Connect provider's email_verified claim from its signed ID token", async () => {
    const issuer = "https://id.example.org";

    const verified = await exchangeWith("oidc", issuer, {
      email: "ola@example.org",
      email_verified: true,
    });
    expect(verified.identity).toEqual({
      issuer,
      subject: "subject-1",
      email: "ola@example.org",
      emailVerified: true,
    });
    expect(verified.calls.find((call) => call.url === `${issuer}/token`)?.body).toContain(
      "code_verifier=" + "v".repeat(43),
    );
    expect(
      (await exchangeWith("oidc", issuer, { email: "ola@example.org", email_verified: false }))
        .identity,
    ).toMatchObject({ email: "ola@example.org", emailVerified: false });
    expect(
      (await exchangeWith("oidc", issuer, { email: "ola@example.org" })).identity,
    ).toMatchObject({ emailVerified: false });
    expect((await exchangeWith("oidc", issuer, { email_verified: true })).identity).toEqual({
      issuer,
      subject: "subject-1",
    });
  });

  it("counts Google's email verified only as its email_verified claim says", async () => {
    const issuer = "https://accounts.google.com";

    expect(
      (
        await exchangeWith("google", issuer, {
          email: "ola@gmail.com",
          email_verified: true,
          name: "Ola",
        })
      ).identity,
    ).toEqual({
      issuer,
      subject: "subject-1",
      email: "ola@gmail.com",
      emailVerified: true,
      name: "Ola",
    });
    expect(
      (await exchangeWith("google", issuer, { email: "ola@example.org", email_verified: false }))
        .identity,
    ).toMatchObject({ emailVerified: false });
  });

  it("refuses an ID token of another issuer or nonce", async () => {
    const issuer = "https://id.example.org";

    await expect(
      exchangeWith("oidc", issuer, { iss: "https://evil.example.org" }),
    ).rejects.toBeInstanceOf(SsoExchangeFailedError);
    await expect(exchangeWith("oidc", issuer, { nonce: "other" })).rejects.toBeInstanceOf(
      SsoExchangeFailedError,
    );
  });

  it("refuses a callback whose state isn't the flow's before calling the token endpoint", async () => {
    const issuer = "https://id.example.org";
    const { adapter, calls } = adapterOf(discoveryOf(issuer));

    await expect(
      adapter.exchange(
        { kind: "oidc", issuer, clientId: "c", clientSecret: "s", appleKey: null },
        { ...callback, query: { code: "the-code", state: "forged" } },
      ),
    ).rejects.toBeInstanceOf(SsoExchangeFailedError);
    expect(calls.map((call) => call.url)).toEqual([`${issuer}/.well-known/openid-configuration`]);
  });

  it("discovers an issuer that names itself exactly, and refuses one that names another", async () => {
    const { adapter } = adapterOf({
      ...discoveryOf("https://id.example.org"),
      "https://other.example.org/.well-known/openid-configuration": {
        issuer: "https://elsewhere.example.org",
        authorization_endpoint: "https://elsewhere.example.org/authorize",
      },
    });

    await expect(adapter.discover("https://id.example.org")).resolves.toBeUndefined();
    await expect(adapter.discover("https://other.example.org")).rejects.toBeInstanceOf(
      SsoDiscoveryFailedError,
    );
    await expect(adapter.discover("https://missing.example.org")).rejects.toBeInstanceOf(
      SsoDiscoveryFailedError,
    );
  });

  it("uses a loopback http:// issuer only when allowed", async () => {
    const issuer = "http://127.0.0.1:9400";
    const allowed = adapterOf(discoveryOf(issuer), { allowLoopbackHttp: true });
    const refused = adapterOf(discoveryOf(issuer), { allowLoopbackHttp: false });

    await expect(allowed.adapter.discover(issuer)).resolves.toBeUndefined();
    const url = await allowed.adapter.authorizationUrl(
      { kind: "oidc", issuer, clientId: "c", clientSecret: "s", appleKey: null },
      { redirectUri: REDIRECT_URI, state: "s1", nonce: "n1", codeChallenge: "c1" },
    );
    expect(url.href.startsWith(`${issuer}/authorize?`)).toBe(true);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "c",
      redirect_uri: REDIRECT_URI,
      response_type: "code",
      scope: "openid email profile",
      state: "s1",
      nonce: "n1",
      code_challenge: "c1",
      code_challenge_method: "S256",
    });
    await expect(refused.adapter.discover(issuer)).rejects.toBeInstanceOf(SsoDiscoveryFailedError);
    expect(refused.calls).toEqual([]);
  });

  it("discovers an issuer once an hour, and keeps its last metadata while it's out of reach", async () => {
    const issuer = "https://id.example.org";
    const routes: Record<string, unknown> = discoveryOf(issuer);
    const { adapter, calls, clock } = adapterOf(routes);
    const provider = {
      kind: "oidc",
      issuer,
      clientId: "c",
      clientSecret: "s",
      appleKey: null,
    } as const;
    const request = { redirectUri: REDIRECT_URI, state: "s", nonce: "n", codeChallenge: "c" };

    await adapter.authorizationUrl(provider, request);
    await adapter.authorizationUrl(provider, request);
    expect(calls).toHaveLength(1);

    clock.advance({ minutes: 61 });
    delete routes[`${issuer}/.well-known/openid-configuration`];
    const url = await adapter.authorizationUrl(provider, request);

    expect(calls).toHaveLength(2);
    expect(url.href.startsWith(`${issuer}/authorize?`)).toBe(true);
  });
});
