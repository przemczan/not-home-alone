import { generateKeyPairSync } from "node:crypto";
import { decodeJwt, decodeProtectedHeader, jwtVerify } from "jose";
import { describe, expect, it } from "vitest";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { fakeProviderFetch, idTokenSigner } from "../../../../test-support/fake-provider-fetch.ts";
import { APPLE_ISSUER } from "../../domain/sso.ts";
import { SsoExchangeFailedError } from "../../ports/sso-protocol.ts";
import { APPLE_ORIGIN, AppleAdapter, nameOf } from "./apple-adapter.ts";
import { OpenidClientSupport } from "./openid-client-support.ts";

const REDIRECT_URI = "https://home.example.org/api/v1/sso/p1/callback";
const keys = generateKeyPairSync("ec", { namedCurve: "P-256" });

const provider = {
  kind: "apple",
  issuer: APPLE_ISSUER,
  clientId: "org.example.home.signin",
  clientSecret: keys.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  appleKey: { teamId: "TEAM123456", keyId: "KEY1234567" },
} as const;

const callback = {
  redirectUri: REDIRECT_URI,
  query: { code: "the-code", state: "the-state" },
  expectedState: "the-state",
  expectedNonce: "n",
  codeVerifier: "v".repeat(43),
};

function adapterOf(
  routes: Record<string, unknown>,
  options: { clock?: FakeClock; origin?: string; allowLoopbackHttp?: boolean } = {},
) {
  const { fetch, calls } = fakeProviderFetch(routes);
  const support = new OpenidClientSupport({
    clock: options.clock ?? new FakeClock(),
    allowLoopbackHttp: options.allowLoopbackHttp ?? false,
    fetch,
  });
  return { adapter: new AppleAdapter(support, options.origin), calls };
}

/** Exchanges a code at Apple, whose token endpoint answers `claims` signed, with `query` posted. */
async function exchangeWith(
  claims: Record<string, unknown>,
  query: Record<string, string> = callback.query,
) {
  const clock = new FakeClock();
  const signer = await idTokenSigner(clock);
  const idToken = await signer.sign({
    iss: APPLE_ISSUER,
    aud: provider.clientId,
    sub: "001234.abcdef",
    nonce: "n",
    ...claims,
  });
  const { adapter, calls } = adapterOf(
    {
      [`${APPLE_ORIGIN}/auth/keys`]: { keys: [signer.jwk] },
      [`${APPLE_ORIGIN}/auth/token`]: {
        access_token: "at",
        token_type: "Bearer",
        id_token: idToken,
      },
    },
    { clock },
  );
  const identity = await adapter.exchange(provider, { ...callback, query });
  return { identity, calls, clock };
}

/** Whether an exchange counted an email verified with these claims. */
async function verifiedOf(claims: Record<string, unknown>): Promise<boolean | undefined> {
  return (await exchangeWith({ email: "ola@example.org", ...claims })).identity.emailVerified;
}

describe("AppleAdapter", () => {
  it("answers an ID token's nonce", () => {
    expect(adapterOf({}).adapter.usesIdToken).toBe(true);
  });

  it("sends the browser to Apple with its scopes, a posted answer, the nonce and PKCE", async () => {
    const { adapter, calls } = adapterOf({});

    const url = await adapter.authorizationUrl(provider, {
      redirectUri: REDIRECT_URI,
      state: "s1",
      nonce: "n1",
      codeChallenge: "c1",
    });

    expect(`${url.origin}${url.pathname}`).toBe("https://appleid.apple.com/auth/authorize");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: provider.clientId,
      redirect_uri: REDIRECT_URI,
      response_type: "code",
      response_mode: "form_post",
      scope: "openid email name",
      state: "s1",
      nonce: "n1",
      code_challenge: "c1",
      code_challenge_method: "S256",
    });
    expect(calls).toEqual([]);
  });

  it("signs a 5-minute ES256 client secret of the team for the Services ID with the key", async () => {
    const clock = new FakeClock();
    const { adapter } = adapterOf({}, { clock });

    const secret = await adapter.clientSecretOf(provider);

    expect(decodeProtectedHeader(secret)).toEqual({ alg: "ES256", kid: "KEY1234567" });
    const now = Math.floor(clock.now().getTime() / 1000);
    expect(decodeJwt(secret)).toEqual({
      iss: "TEAM123456",
      sub: provider.clientId,
      aud: APPLE_ISSUER,
      iat: now,
      exp: now + 300,
    });
    await expect(
      jwtVerify(secret, keys.publicKey, { currentDate: clock.now() }),
    ).resolves.toBeDefined();
  });

  it("exchanges the code with the signed client secret posted, and checks the ID token", async () => {
    const { identity, calls } = await exchangeWith({
      email: "abc123@privaterelay.appleid.com",
      email_verified: "true",
      is_private_email: "true",
    });

    expect(identity).toEqual({
      issuer: APPLE_ISSUER,
      subject: "001234.abcdef",
      email: "abc123@privaterelay.appleid.com",
      emailVerified: true,
    });
    const token = calls.find((call) => call.url === `${APPLE_ORIGIN}/auth/token`);
    const body = new URLSearchParams(token?.body);
    expect(body.get("client_id")).toBe(provider.clientId);
    expect(body.get("code_verifier")).toBe(callback.codeVerifier);
    expect(decodeJwt(body.get("client_secret") ?? "")).toMatchObject({ iss: "TEAM123456" });
    expect(token?.headers["authorization"]).toBeUndefined();
  });

  it("counts a private relay email verified, and another only when Apple says so", async () => {
    expect(await verifiedOf({ is_private_email: "true" })).toBe(true);
    expect(await verifiedOf({ is_private_email: true, email_verified: false })).toBe(true);
    expect(await verifiedOf({ email_verified: true })).toBe(true);
    expect(await verifiedOf({ email_verified: "false", is_private_email: "false" })).toBe(false);
    expect(await verifiedOf({})).toBe(false);
  });

  it("names the member from the user Apple posts on the first sign-in", async () => {
    const { identity } = await exchangeWith(
      {},
      {
        ...callback.query,
        user: JSON.stringify({
          name: { firstName: " Ola ", lastName: "Nowak" },
          email: "ola@example.org",
        }),
      },
    );

    expect(identity.name).toBe("Ola Nowak");
  });

  it("refuses an ID token of another issuer, audience or nonce", async () => {
    for (const claims of [{ iss: "https://evil.example.org" }, { aud: "other" }, { nonce: "x" }]) {
      await expect(exchangeWith(claims)).rejects.toBeInstanceOf(SsoExchangeFailedError);
    }
  });

  it("reaches Apple's endpoints at another origin, a loopback http:// one only when allowed", async () => {
    const origin = "http://127.0.0.1:8481";
    const allowed = adapterOf({}, { origin, allowLoopbackHttp: true });

    const url = await allowed.adapter.authorizationUrl(provider, {
      redirectUri: REDIRECT_URI,
      state: "s1",
      nonce: "n1",
      codeChallenge: "c1",
    });

    expect(`${url.origin}${url.pathname}`).toBe(`${origin}/auth/authorize`);
    await expect(
      adapterOf({}, { origin, allowLoopbackHttp: false }).adapter.exchange(provider, callback),
    ).rejects.toBeInstanceOf(SsoExchangeFailedError);
  });
});

describe("nameOf", () => {
  it("joins the first and last name, and reads nothing else", () => {
    expect(nameOf(JSON.stringify({ name: { firstName: "Ola" } }))).toBe("Ola");
    expect(nameOf(JSON.stringify({ name: { lastName: " Nowak " } }))).toBe("Nowak");
    expect(nameOf(JSON.stringify({ name: { firstName: " ", lastName: "" } }))).toBeNull();
    expect(nameOf(JSON.stringify({ email: "ola@example.org" }))).toBeNull();
    expect(nameOf(JSON.stringify({ name: "Ola" }))).toBeNull();
    expect(nameOf("{not json")).toBeNull();
    expect(nameOf(undefined)).toBeNull();
  });
});
