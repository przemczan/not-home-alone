import {
  GOOGLE_ISSUER,
  problemMediaType,
  problemTypes,
  type AppSession,
  type ProblemType,
  type SsoProvider,
  type SsoProvidersSettings,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  auditEntries,
  lastAuditEntry,
  TEST_USER_AGENT,
} from "../../../../../test/support/audit.ts";
import {
  makeFamily,
  sha256,
  type Family,
  type FamilyOptions,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { SSO_FLOW_COOKIE } from "../../../../platform/http/session-cookie.ts";
import { DEFAULT_SECURITY_SETTINGS } from "../../../../platform/security/security-settings.ts";
import {
  FakeGoogleIdTokenVerifier,
  type FakeGoogleAccount,
  type FakeIdTokenClaims,
} from "../../../../test-support/fake-google-id-token-verifier.ts";
import { FakeSsoProtocol } from "../../../../test-support/fake-sso-protocol.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";

const CLIENT_ID = "publisher-web-client.apps.googleusercontent.com";
const OLA: FakeGoogleAccount = { subject: "110169484474386276334", email: "ola@example.org" };
const NONCE_PATH = "/api/v1/app-sign-in/google/nonce";
const SIGN_IN_PATH = "/api/v1/app-sign-in/google";

let protocol: FakeSsoProtocol;
let google: FakeGoogleIdTokenVerifier;
let family: Family;

async function useFamily(options: FamilyOptions = {}): Promise<void> {
  await family.close();
  family = await makeFamily({
    ssoProtocol: protocol,
    googleIdTokenVerifier: google,
    googleServerClientId: CLIENT_ID,
    ...options,
  });
}

beforeEach(async () => {
  protocol = new FakeSsoProtocol();
  google = new FakeGoogleIdTokenVerifier();
  family = await makeFamily({
    ssoProtocol: protocol,
    googleIdTokenVerifier: google,
    googleServerClientId: CLIENT_ID,
  });
});
afterEach(async () => {
  await family.close();
});

interface Call {
  readonly cookie?: string;
  readonly remoteAddress?: string;
}

/** A call from the web app's pages: a cookie, Origin and `x-nha-request`. */
function fromPages(
  method: "GET" | "POST" | "PUT",
  url: string,
  payload?: object,
  call: Call = {},
): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method,
    url,
    headers: { ...apiHeaders, ...(call.cookie === undefined ? {} : { cookie: call.cookie }) },
    remoteAddress: call.remoteAddress ?? family.nextAddress(),
    ...(payload === undefined ? {} : { payload }),
  });
}

/** A call from the app: no cookie, no Origin, no `x-nha-request`. */
function fromApp(
  url: string,
  payload: object | undefined,
  remoteAddress: string,
): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method: "POST",
    url,
    headers: { "user-agent": TEST_USER_AGENT },
    remoteAddress,
    ...(payload === undefined ? {} : { payload }),
  });
}

function expectProblem(response: LightMyRequestResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json()).toMatchObject({ type, status });
}

function makeAdmin(): Promise<SignedInTestMember> {
  return family.makeSignedInMember({ role: "parent", isAdmin: true, username: "admin" });
}

async function addProvider(
  admin: SignedInTestMember,
  details: Record<string, unknown> = {},
): Promise<SsoProvider> {
  const settings = await fromPages("GET", "/api/v1/settings/sso-providers", undefined, {
    cookie: admin.cookie,
  });
  const { newProviderId } = settings.json<SsoProvidersSettings>();
  const response = await fromPages(
    "POST",
    "/api/v1/settings/sso-providers",
    {
      id: newProviderId,
      kind: "google",
      name: "Google",
      clientId: "family-web-client",
      clientSecret: "the-family-client-secret",
      enabled: true,
      ...details,
    },
    { cookie: admin.cookie },
  );
  expect(response.statusCode, response.body).toBe(201);
  return response.json<SsoProvider>();
}

async function setProviderEnabled(
  admin: SignedInTestMember,
  provider: SsoProvider,
  enabled: boolean,
): Promise<void> {
  const response = await fromPages(
    "PUT",
    `/api/v1/settings/sso-providers/${provider.id}`,
    { name: provider.name, clientId: provider.clientId, enabled },
    { cookie: admin.cookie },
  );
  expect(response.statusCode, response.body).toBe(200);
}

/** Links the Google account to the member through Account › Sign-in methods in the browser. */
async function link(
  member: SignedInTestMember,
  provider: SsoProvider,
  account: FakeGoogleAccount,
): Promise<void> {
  const start = await fromPages(
    "POST",
    "/api/v1/account/sso-links/start",
    { providerId: provider.id },
    { cookie: member.cookie },
  );
  expect(start.statusCode, start.body).toBe(200);
  const flowCookie = start.cookies.find((cookie) => cookie.name === SSO_FLOW_COOKIE);
  const query = protocol.authorize(start.json<{ url: string }>().url, account);
  const callback = await family.app.inject({
    method: "GET",
    url: `/api/v1/sso/${provider.id}/callback?${new URLSearchParams(query).toString()}`,
    headers: { cookie: `${SSO_FLOW_COOKIE}=${flowCookie?.value ?? ""}` },
    remoteAddress: family.nextAddress(),
  });
  expect(callback.headers.location).toBe("/account/sign-in-methods");
}

/** A family offering the sign-in: its Google provider, and Ola, a Child, linked to it. */
async function offered(): Promise<{
  admin: SignedInTestMember;
  provider: SsoProvider;
  ola: SignedInTestMember;
}> {
  const admin = await makeAdmin();
  const provider = await addProvider(admin);
  const ola = await family.makeSignedInMember({ role: "child", username: "ola" });
  await link(ola, provider, OLA);
  return { admin, provider, ola };
}

async function issuedNonce(remoteAddress = family.nextAddress()): Promise<string> {
  const response = await fromApp(NONCE_PATH, undefined, remoteAddress);
  expect(response.statusCode, response.body).toBe(200);
  return response.json<{ nonce: string }>().nonce;
}

function signIn(
  token: string,
  nonce: string,
  remoteAddress = family.nextAddress(),
): Promise<LightMyRequestResponse> {
  return fromApp(SIGN_IN_PATH, { idToken: token, nonce }, remoteAddress);
}

/** The account picker's token for the account and nonce, for the publisher's client by default. */
function idToken(
  account: FakeGoogleAccount,
  nonce: string,
  claims: Partial<FakeIdTokenClaims> = {},
): string {
  return google.idToken(account, { audience: CLIENT_ID, nonce, ...claims });
}

function failedDetails(): unknown {
  return lastAuditEntry(family, "sign-in.failed").details;
}

function linkLastUsedAt(memberId: string): unknown {
  return family.database.sqlite
    .prepare<[string], { last_used_at: number | null }>(
      "SELECT last_used_at FROM sso_links WHERE member_id = ?",
    )
    .get(memberId)?.last_used_at;
}

function sessionCount(): number {
  return (
    family.database.sqlite.prepare<[], { n: number }>("SELECT count(*) AS n FROM sessions").get()
      ?.n ?? 0
  );
}

/** Whether the providers' list tells the app it may sign in with a phone Google account. */
async function listed(): Promise<unknown> {
  return (await fromPages("GET", "/api/v1/sso/providers")).json<{
    googleAccountSignIn: unknown;
  }>().googleAccountSignIn;
}

describe("whether the family offers phone Google account sign-in", () => {
  it("offers it with the publisher's client and an enabled Google provider", async () => {
    const admin = await makeAdmin();
    expect(await listed()).toBe(false);
    expectProblem(
      await fromApp(NONCE_PATH, undefined, family.nextAddress()),
      404,
      problemTypes.notFound,
    );

    const provider = await addProvider(admin);
    expect(await listed()).toBe(true);
    expect(await issuedNonce()).toMatch(/^[A-Za-z0-9_-]{43}$/);

    await setProviderEnabled(admin, provider, false);
    expect(await listed()).toBe(false);
    expectProblem(
      await fromApp(NONCE_PATH, undefined, family.nextAddress()),
      404,
      problemTypes.notFound,
    );
  });

  it("doesn't offer it without the publisher's client", async () => {
    await useFamily({ googleServerClientId: "" });
    await addProvider(await makeAdmin());

    expect(await listed()).toBe(false);
    expectProblem(
      await fromApp(NONCE_PATH, undefined, family.nextAddress()),
      404,
      problemTypes.notFound,
    );
  });

  it("doesn't offer it through a generic provider at Google's issuer", async () => {
    await addProvider(await makeAdmin(), { kind: "oidc", issuer: GOOGLE_ISSUER });

    expect(await listed()).toBe(false);
    expectProblem(
      await fromApp(NONCE_PATH, undefined, family.nextAddress()),
      404,
      problemTypes.notFound,
    );
  });
});

describe("issuing a nonce", () => {
  it("keeps only its hash, for 5 minutes", async () => {
    await addProvider(await makeAdmin());

    const nonce = await issuedNonce();

    const row = family.database.sqlite
      .prepare<[], Record<string, unknown>>("SELECT * FROM google_sign_in_nonces")
      .get();
    expect(row).toMatchObject({
      family_id: family.familyId,
      nonce_hash: sha256(nonce),
      expires_at: family.clock.now().getTime() + 5 * 60 * 1000,
      used_at: null,
    });
    expect(JSON.stringify(row)).not.toContain(nonce);
  });
});

describe("signing in with a phone Google account", () => {
  it("starts an own-device app session for the linked member and answers its bearer token", async () => {
    const { provider, ola } = await offered();
    const nonce = await issuedNonce();

    const response = await signIn(idToken(OLA, nonce), nonce);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers["set-cookie"]).toBeUndefined();
    const { token, session } = response.json<AppSession>();
    expect(session).toMatchObject({ member: { id: ola.member.id }, sharedDevice: false });
    const row = family.database.sqlite
      .prepare<[Buffer], { id: string; client: string; shared_device: number; member_id: string }>(
        "SELECT id, client, shared_device, member_id FROM sessions WHERE token_hash = ?",
      )
      .get(sha256(token));
    expect(row).toMatchObject({ client: "app", shared_device: 0, member_id: ola.member.id });
    expect(linkLastUsedAt(ola.member.id)).toBe(family.clock.now().getTime());
    expect(lastAuditEntry(family, "sign-in.succeeded")).toMatchObject({
      details: {
        method: "google-account",
        providerId: provider.id,
        sessionId: row?.id,
        sharedDevice: false,
      },
      actor: { kind: "member", memberId: ola.member.id },
      targetMemberId: ola.member.id,
      outcome: "succeeded",
    });

    const own = await family.app.inject({
      method: "GET",
      url: "/api/v1/session",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(own.statusCode, own.body).toBe(200);
  });

  it("refuses a token for another audience", async () => {
    const { provider } = await offered();
    const nonce = await issuedNonce();

    const response = await signIn(idToken(OLA, nonce, { audience: "another-client" }), nonce);

    expectProblem(response, 401, problemTypes.signInFailed);
    expect(failedDetails()).toEqual({
      method: "google-account",
      providerId: provider.id,
      reason: "provider-error",
    });
  });

  it("refuses a token asked with another nonce than the one sent", async () => {
    const { provider } = await offered();
    const nonce = await issuedNonce();
    const otherNonce = await issuedNonce();

    expectProblem(await signIn(idToken(OLA, otherNonce), nonce), 401, problemTypes.signInFailed);
    expect(failedDetails()).toEqual({
      method: "google-account",
      providerId: provider.id,
      reason: "provider-error",
    });
  });

  it("refuses an expired token, or one Google didn't sign", async () => {
    await offered();
    const nonce = await issuedNonce();
    expectProblem(
      await signIn(idToken(OLA, nonce, { expired: true }), nonce),
      401,
      problemTypes.signInFailed,
    );
    const another = await issuedNonce();
    expectProblem(await signIn("forged-token", another), 401, problemTypes.signInFailed);
    expect(failedDetails()).toMatchObject({ reason: "provider-error" });
  });

  it("uses a nonce up once, whatever the outcome", async () => {
    const { provider } = await offered();
    const nonce = await issuedNonce();
    expect((await signIn(idToken(OLA, nonce), nonce)).statusCode).toBe(200);

    expectProblem(await signIn(idToken(OLA, nonce), nonce), 401, problemTypes.signInFailed);
    expect(failedDetails()).toEqual({
      method: "google-account",
      providerId: provider.id,
      reason: "flow-invalid",
    });

    const refused = await issuedNonce();
    await signIn(idToken(OLA, refused, { audience: "another-client" }), refused);
    expectProblem(await signIn(idToken(OLA, refused), refused), 401, problemTypes.signInFailed);
    expect(failedDetails()).toMatchObject({ reason: "flow-invalid" });
  });

  it("refuses a nonce the server never issued, or after its 5 minutes", async () => {
    await offered();
    const unknown = "an-unknown-nonce-0123456789";
    expectProblem(await signIn(idToken(OLA, unknown), unknown), 401, problemTypes.signInFailed);
    expect(failedDetails()).toMatchObject({ reason: "flow-invalid" });

    const nonce = await issuedNonce();
    family.clock.advance({ minutes: 5 });
    expectProblem(await signIn(idToken(OLA, nonce), nonce), 401, problemTypes.signInFailed);
    expect(failedDetails()).toMatchObject({ reason: "flow-invalid" });
  });

  it("refuses a Google account linked to no member, linking and making none", async () => {
    const { provider } = await offered();
    const members = sessionCount();
    const nonce = await issuedNonce();

    const response = await signIn(idToken({ subject: "someone-else" }, nonce), nonce);

    expectProblem(response, 401, problemTypes.signInFailed);
    expect(failedDetails()).toEqual({
      method: "google-account",
      providerId: provider.id,
      reason: "unknown-identity",
    });
    expect(lastAuditEntry(family, "sign-in.failed").targetMemberId).toBeNull();
    expect(sessionCount()).toBe(members);
    const links = family.database.sqlite
      .prepare<[], { n: number }>("SELECT count(*) AS n FROM sso_links")
      .get()?.n;
    expect(links).toBe(1);
  });

  it("refuses a disabled member", async () => {
    const { provider, ola } = await offered();
    family.database.sqlite
      .prepare("UPDATE members SET disabled_at = ? WHERE id = ?")
      .run(family.clock.now().getTime(), ola.member.id);
    const nonce = await issuedNonce();

    expectProblem(await signIn(idToken(OLA, nonce), nonce), 401, problemTypes.signInFailed);
    expect(lastAuditEntry(family, "sign-in.failed")).toMatchObject({
      details: { method: "google-account", providerId: provider.id, reason: "member-disabled" },
      targetMemberId: ola.member.id,
    });
  });

  it("refuses once the Google provider is disabled", async () => {
    const { admin, provider } = await offered();
    const nonce = await issuedNonce();
    await setProviderEnabled(admin, provider, false);

    expectProblem(await signIn(idToken(OLA, nonce), nonce), 401, problemTypes.signInFailed);
    expect(failedDetails()).toEqual({
      method: "google-account",
      providerId: provider.id,
      reason: "provider-disabled",
    });
  });

  it("sends a member who confirms with a second factor to the browser, counting no failure", async () => {
    const { provider } = await offered();
    const admin = await family.makeSignedInMember({
      role: "parent",
      isAdmin: true,
      username: "second-admin",
    });
    const account = { subject: "admin-google-account" };
    await link(admin, provider, account);
    const sessions = sessionCount();
    const failures = auditEntries(family, "sign-in.failed").length;
    const remoteAddress = family.nextAddress();

    for (let tries = 0; tries <= DEFAULT_SECURITY_SETTINGS.signInFailuresPerMinute; tries += 1) {
      const nonce = await issuedNonce(remoteAddress);
      expectProblem(
        await signIn(idToken(account, nonce), nonce, remoteAddress),
        403,
        problemTypes.secondFactorRequired,
      );
    }

    expect(sessionCount()).toBe(sessions);
    expect(linkLastUsedAt(admin.member.id)).toBeNull();
    expect(auditEntries(family, "sign-in.failed")).toHaveLength(failures);
    const nonce = await issuedNonce(remoteAddress);
    expect((await signIn(idToken(OLA, nonce), nonce, remoteAddress)).statusCode).toBe(200);
  });

  it("counts failures against the address's limit on failed sign-ins", async () => {
    await offered();
    const remoteAddress = family.nextAddress();
    for (
      let failures = 0;
      failures < DEFAULT_SECURITY_SETTINGS.signInFailuresPerMinute;
      failures += 1
    ) {
      const nonce = await issuedNonce(remoteAddress);
      expectProblem(
        await signIn("forged-token", nonce, remoteAddress),
        401,
        problemTypes.signInFailed,
      );
    }

    expectProblem(
      await fromApp(NONCE_PATH, undefined, remoteAddress),
      429,
      problemTypes.rateLimited,
    );
    const nonce = await issuedNonce();
    expectProblem(
      await signIn(idToken(OLA, nonce), nonce, remoteAddress),
      429,
      problemTypes.rateLimited,
    );
    expect(lastAuditEntry(family, "sign-in.rate-limited").details).toMatchObject({
      limit: "address",
    });
    expect((await signIn(idToken(OLA, nonce), nonce)).statusCode).toBe(200);
  });

  it("never records the ID token, the nonce or the account's email", async () => {
    await offered();
    const nonces: string[] = [];
    for (const audience of [CLIENT_ID, "another-client"]) {
      const nonce = await issuedNonce();
      nonces.push(nonce);
      await signIn(idToken(OLA, nonce, { audience }), nonce);
    }

    const entries = JSON.stringify([
      ...auditEntries(family, "sign-in.succeeded"),
      ...auditEntries(family, "sign-in.failed"),
    ]);
    for (const secret of [...google.secrets, ...nonces, OLA.email ?? ""]) {
      expect(entries).not.toContain(secret);
    }
  });
});
