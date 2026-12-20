import { describe, expect, it } from "vitest";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { fakeProviderFetch, idTokenSigner } from "../../../../test-support/fake-provider-fetch.ts";
import {
  MICROSOFT_CONSUMERS_TENANT_ID,
  MICROSOFT_TENANT_ISSUER_TEMPLATE,
  microsoftIssuerOf,
  microsoftTenantIssuer,
  type MicrosoftAccounts,
} from "../../domain/sso.ts";
import { SsoDiscoveryFailedError, SsoExchangeFailedError } from "../../ports/sso-protocol.ts";
import { MicrosoftAdapter, microsoftAuthorityOf } from "./microsoft-adapter.ts";
import { OpenidClientSupport } from "./openid-client-support.ts";

const REDIRECT_URI = "https://home.example.org/api/v1/sso/p1/callback";
const LOGIN = "https://login.microsoftonline.com";
const TENANT_A = "11111111-1111-4111-8111-111111111111";
const TENANT_B = "22222222-2222-4222-8222-222222222222";
const CONSUMERS_ISSUER = microsoftTenantIssuer(MICROSOFT_CONSUMERS_TENANT_ID);

const PERSONAL: MicrosoftAccounts = { choice: "personal", tenantId: null };
const EVERYONE: MicrosoftAccounts = { choice: "personal-and-work-or-school", tenantId: null };
const ORGANISATION_A: MicrosoftAccounts = { choice: "one-organisation", tenantId: TENANT_A };

const callback = {
  redirectUri: REDIRECT_URI,
  query: { code: "the-code", state: "the-state" },
  expectedState: "the-state",
  expectedNonce: "n",
  codeVerifier: "v".repeat(43),
};

function providerOf(accounts: MicrosoftAccounts) {
  return {
    kind: "microsoft",
    issuer: microsoftIssuerOf(accounts),
    clientId: "ms-client",
    clientSecret: "ms-secret",
    appleKey: null,
  } as const;
}

/** Microsoft's discovery at a tenant segment, naming `issuer`, as login.microsoftonline.com does. */
function discoveryAt(segment: string, issuer: string): Record<string, unknown> {
  return {
    [`${LOGIN}/${segment}/v2.0/.well-known/openid-configuration`]: {
      issuer,
      authorization_endpoint: `${LOGIN}/${segment}/oauth2/v2.0/authorize`,
      token_endpoint: `${LOGIN}/${segment}/oauth2/v2.0/token`,
      jwks_uri: `${LOGIN}/${segment}/discovery/v2.0/keys`,
    },
  };
}

const allDiscovery = {
  ...discoveryAt("consumers", CONSUMERS_ISSUER),
  ...discoveryAt("common", MICROSOFT_TENANT_ISSUER_TEMPLATE),
  ...discoveryAt(TENANT_A, microsoftTenantIssuer(TENANT_A)),
};

function adapterOf(routes: Record<string, unknown>, clock = new FakeClock()) {
  const { fetch, calls } = fakeProviderFetch(routes);
  const support = new OpenidClientSupport({ clock, allowLoopbackHttp: false, fetch });
  return { adapter: new MicrosoftAdapter(support), calls };
}

const SEGMENTS: Record<MicrosoftAccounts["choice"], string> = {
  personal: "consumers",
  "personal-and-work-or-school": "common",
  "one-organisation": TENANT_A,
};

/** Exchanges a code at the provider's authority, whose token endpoint answers `claims` signed. */
async function exchangeWith(accounts: MicrosoftAccounts, claims: Record<string, unknown>) {
  const clock = new FakeClock();
  const signer = await idTokenSigner(clock);
  const segment = SEGMENTS[accounts.choice];
  const idToken = await signer.sign({ aud: "ms-client", sub: "ms-subject", nonce: "n", ...claims });
  const { adapter, calls } = adapterOf(
    {
      ...allDiscovery,
      [`${LOGIN}/${segment}/discovery/v2.0/keys`]: { keys: [signer.jwk] },
      [`${LOGIN}/${segment}/oauth2/v2.0/token`]: {
        access_token: "at",
        token_type: "Bearer",
        id_token: idToken,
      },
    },
    clock,
  );
  const identity = await adapter.exchange(providerOf(accounts), callback);
  return { identity, calls };
}

/** A token of tenant `tid` whose issuer is that tenant's own. */
function tenantClaims(tid: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { iss: microsoftTenantIssuer(tid), tid, email: "ola@example.org", name: "Ola", ...extra };
}

/** Whether the exchange counted the token's email verified. */
async function verified(
  accounts: MicrosoftAccounts,
  claims: Record<string, unknown>,
): Promise<boolean | undefined> {
  return (await exchangeWith(accounts, claims)).identity.emailVerified;
}

describe("MicrosoftAdapter", () => {
  it("answers an ID token's nonce", () => {
    expect(adapterOf({}).adapter.usesIdToken).toBe(true);
  });

  it("sends each choice of accounts to its own authority with OpenID's scopes, nonce and PKCE", async () => {
    for (const accounts of [PERSONAL, EVERYONE, ORGANISATION_A]) {
      const segment = SEGMENTS[accounts.choice];
      const { adapter, calls } = adapterOf(allDiscovery);

      const url = await adapter.authorizationUrl(providerOf(accounts), {
        redirectUri: REDIRECT_URI,
        state: "s1",
        nonce: "n1",
        codeChallenge: "c1",
      });

      expect(microsoftAuthorityOf(accounts)).toBe(`${LOGIN}/${segment}/v2.0`);
      expect(calls.map((call) => call.url)).toEqual([
        `${LOGIN}/${segment}/v2.0/.well-known/openid-configuration`,
      ]);
      expect(`${url.origin}${url.pathname}`).toBe(`${LOGIN}/${segment}/oauth2/v2.0/authorize`);
      expect(Object.fromEntries(url.searchParams)).toEqual({
        client_id: "ms-client",
        redirect_uri: REDIRECT_URI,
        response_type: "code",
        scope: "openid email profile",
        state: "s1",
        nonce: "n1",
        code_challenge: "c1",
        code_challenge_method: "S256",
      });
    }
  });

  it("refuses an authority whose discovery names another issuer than the provider's", async () => {
    const { adapter } = adapterOf(discoveryAt(TENANT_A, microsoftTenantIssuer(TENANT_B)));
    const request = { redirectUri: REDIRECT_URI, state: "s", nonce: "n", codeChallenge: "c" };

    await expect(
      adapter.authorizationUrl(providerOf(ORGANISATION_A), request),
    ).rejects.toBeInstanceOf(SsoDiscoveryFailedError);
    await expect(
      adapter.authorizationUrl(
        { ...providerOf(PERSONAL), issuer: "https://id.example.org" },
        request,
      ),
    ).rejects.toBeInstanceOf(SsoDiscoveryFailedError);
  });

  it("names a work account of any tenant by its tenant's own issuer", async () => {
    const { identity, calls } = await exchangeWith(EVERYONE, tenantClaims(TENANT_A));

    expect(identity).toEqual({
      issuer: microsoftTenantIssuer(TENANT_A),
      subject: "ms-subject",
      email: "ola@example.org",
      emailVerified: false,
      name: "Ola",
    });
    const token = calls.find((call) => call.url === `${LOGIN}/common/oauth2/v2.0/token`);
    expect(token?.body).toContain("code_verifier=" + "v".repeat(43));
  });

  it("names a personal account through the common authority by the consumers tenant's issuer", async () => {
    const { identity } = await exchangeWith(EVERYONE, tenantClaims(MICROSOFT_CONSUMERS_TENANT_ID));

    expect(identity).toMatchObject({ issuer: CONSUMERS_ISSUER, emailVerified: true });
  });

  it("refuses a token whose issuer isn't its own tenant's, though of the template's shape", async () => {
    // Tenant A's issuer on a token of tenant B, as tenant B could never sign for tenant A.
    await expect(
      exchangeWith(EVERYONE, { ...tenantClaims(TENANT_B), iss: microsoftTenantIssuer(TENANT_A) }),
    ).rejects.toBeInstanceOf(SsoExchangeFailedError);
    // A tenant's token claiming to be a personal account's.
    await expect(
      exchangeWith(EVERYONE, { ...tenantClaims(TENANT_A), tid: MICROSOFT_CONSUMERS_TENANT_ID }),
    ).rejects.toBeInstanceOf(SsoExchangeFailedError);
    // No tenant at all, so no issuer it could be.
    await expect(
      exchangeWith(EVERYONE, { iss: microsoftTenantIssuer(TENANT_A), email: "ola@example.org" }),
    ).rejects.toBeInstanceOf(SsoExchangeFailedError);
    // The template itself is never a token's issuer.
    await expect(
      exchangeWith(EVERYONE, { ...tenantClaims(TENANT_A), iss: MICROSOFT_TENANT_ISSUER_TEMPLATE }),
    ).rejects.toBeInstanceOf(SsoExchangeFailedError);
  });

  it("takes only its own tenant's tokens for personal accounts or one organisation", async () => {
    expect(
      (await exchangeWith(PERSONAL, tenantClaims(MICROSOFT_CONSUMERS_TENANT_ID))).identity,
    ).toMatchObject({ issuer: CONSUMERS_ISSUER, subject: "ms-subject" });
    expect((await exchangeWith(ORGANISATION_A, tenantClaims(TENANT_A))).identity).toMatchObject({
      issuer: microsoftTenantIssuer(TENANT_A),
    });

    await expect(exchangeWith(PERSONAL, tenantClaims(TENANT_A))).rejects.toBeInstanceOf(
      SsoExchangeFailedError,
    );
    await expect(exchangeWith(ORGANISATION_A, tenantClaims(TENANT_B))).rejects.toBeInstanceOf(
      SsoExchangeFailedError,
    );
    await expect(
      exchangeWith(ORGANISATION_A, tenantClaims(MICROSOFT_CONSUMERS_TENANT_ID)),
    ).rejects.toBeInstanceOf(SsoExchangeFailedError);
  });

  it("counts a personal account's email verified, and a work account's only with xms_edov", async () => {
    expect(await verified(PERSONAL, tenantClaims(MICROSOFT_CONSUMERS_TENANT_ID))).toBe(true);
    expect(await verified(EVERYONE, tenantClaims(TENANT_A, { xms_edov: true }))).toBe(true);
    expect(await verified(ORGANISATION_A, tenantClaims(TENANT_A, { xms_edov: true }))).toBe(true);
    expect(await verified(EVERYONE, tenantClaims(TENANT_A, { xms_edov: false }))).toBe(false);
    expect(await verified(ORGANISATION_A, tenantClaims(TENANT_A))).toBe(false);
    expect(await verified(EVERYONE, tenantClaims(TENANT_A, { xms_edov: "true" }))).toBe(false);
  });

  it("leaves out an email the token doesn't hold", async () => {
    const { identity } = await exchangeWith(ORGANISATION_A, {
      iss: microsoftTenantIssuer(TENANT_A),
      tid: TENANT_A,
    });

    expect(identity).toEqual({ issuer: microsoftTenantIssuer(TENANT_A), subject: "ms-subject" });
  });
});
