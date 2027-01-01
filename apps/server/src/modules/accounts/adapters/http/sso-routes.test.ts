import { generateKeyPairSync } from "node:crypto";
import {
  APPLE_ISSUER,
  GITHUB_ISSUER,
  GOOGLE_ISSUER,
  problemMediaType,
  problemTypes,
  type ProblemType,
  type SignInMethods,
  type SsoLink,
  type SsoProvider,
  type SsoProvidersSettings,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditEntries, auditRows, lastAuditEntry } from "../../../../../test/support/audit.ts";
import {
  challengeCookieHeader,
  challengeTokenOf,
  currentTotpCode,
  makeFamily,
  sessionCookieHeader,
  sessionTokenOf,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { loadConfig } from "../../../../platform/config.ts";
import { DEFAULT_SECURITY_SETTINGS } from "../../../../platform/security/security-settings.ts";
import {
  CHALLENGE_COOKIE,
  SESSION_COOKIE,
  SSO_FLOW_COOKIE,
} from "../../../../platform/http/session-cookie.ts";
import { FakeSsoProtocol, type FakeIdentity } from "../../../../test-support/fake-sso-protocol.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";

const ISSUER = "https://id.example.org";
const CLIENT_SECRET = "the-client-secret-only-the-server-knows";
const SIGN_IN_FAILED = "/sign-in?error=sign-in-failed";

let fake: FakeSsoProtocol;
let family: Family;

beforeEach(async () => {
  fake = new FakeSsoProtocol();
  family = await makeFamily({ ssoProtocol: fake });
});
afterEach(async () => {
  await family.close();
});

interface Call {
  readonly cookie?: string;
  readonly remoteAddress?: string;
}

function send(
  method: "GET" | "POST" | "PUT" | "DELETE",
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

function expectProblem(response: LightMyRequestResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json()).toMatchObject({ type, status });
}

function expectRedirect(response: LightMyRequestResponse, location: string): void {
  expect(response.statusCode, response.body).toBe(303);
  expect(response.headers.location).toBe(location);
  expect(response.body).toBe("");
  // The flow works once, whatever its outcome: its cookie goes.
  expect(response.cookies.find((each) => each.name === SSO_FLOW_COOKIE)).toMatchObject({
    value: "",
    maxAge: 0,
  });
}

/** A Parent marked admin, with the authenticator app an admin needs, signed in recently. */
function makeAdmin(): Promise<SignedInTestMember> {
  return family.makeSignedInMember({ role: "parent", isAdmin: true, username: "ola" });
}

async function addProvider(
  admin: SignedInTestMember,
  details: Record<string, unknown> = {},
): Promise<SsoProvider> {
  const settings = await send("GET", "/api/v1/settings/sso-providers", undefined, {
    cookie: admin.cookie,
  });
  const { newProviderId } = settings.json<SsoProvidersSettings>();
  const response = await send(
    "POST",
    "/api/v1/settings/sso-providers",
    {
      id: newProviderId,
      kind: "oidc",
      name: "Family ID",
      issuer: ISSUER,
      clientId: "nothomealone",
      clientSecret: CLIENT_SECRET,
      enabled: true,
      ...details,
    },
    { cookie: admin.cookie },
  );
  expect(response.statusCode, response.body).toBe(201);
  return response.json<SsoProvider>();
}

function changeProvider(
  admin: SignedInTestMember,
  provider: SsoProvider,
  change: Record<string, unknown>,
): Promise<LightMyRequestResponse> {
  return send(
    "PUT",
    `/api/v1/settings/sso-providers/${provider.id}`,
    { name: provider.name, clientId: provider.clientId, enabled: provider.enabled, ...change },
    { cookie: admin.cookie },
  );
}

/** The `cookie` header carrying the flow cookie a start answer set. */
function flowCookieOf(response: LightMyRequestResponse): string {
  const cookie = response.cookies.find((each) => each.name === SSO_FLOW_COOKIE);
  if (cookie === undefined || cookie.value === "") throw new Error("The start set no flow cookie");
  return `${SSO_FLOW_COOKIE}=${cookie.value}`;
}

interface Started {
  readonly url: string;
  readonly cookie: string;
}

async function started(response: LightMyRequestResponse): Promise<Started> {
  expect(response.statusCode, response.body).toBe(200);
  return { url: response.json<{ url: string }>().url, cookie: flowCookieOf(response) };
}

async function startSignIn(
  providerId: string,
  body: object = {},
  call: Call = {},
): Promise<Started> {
  return started(await send("POST", `/api/v1/sso/${providerId}/start`, body, call));
}

/** The provider sends the browser back: a cross-site GET, which carries only the Lax flow cookie. */
function callback(
  providerId: string,
  query: Record<string, string>,
  flowCookie: string | undefined,
  remoteAddress?: string,
): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method: "GET",
    url: `/api/v1/sso/${providerId}/callback?${new URLSearchParams(query).toString()}`,
    headers: flowCookie === undefined ? {} : { cookie: flowCookie },
    remoteAddress: remoteAddress ?? family.nextAddress(),
  });
}

/** A whole round trip: start, the provider signing `identity` in, and the callback. */
async function roundTrip(
  providerId: string,
  start: Started,
  identity: FakeIdentity,
): Promise<LightMyRequestResponse> {
  return callback(providerId, fake.authorize(start.url, identity), start.cookie);
}

async function signInWith(
  providerId: string,
  identity: FakeIdentity,
  body: object = {},
): Promise<LightMyRequestResponse> {
  return roundTrip(providerId, await startSignIn(providerId, body), identity);
}

/** Links `identity` to the member through Account › Sign-in methods. */
async function link(
  member: SignedInTestMember,
  providerId: string,
  identity: FakeIdentity,
): Promise<void> {
  const start = await started(
    await send(
      "POST",
      "/api/v1/account/sso-links/start",
      { providerId },
      { cookie: member.cookie },
    ),
  );
  expectRedirect(await roundTrip(providerId, start, identity), "/account/sign-in-methods");
}

async function ownMethods(member: { readonly cookie: string }): Promise<SignInMethods> {
  const response = await send("GET", "/api/v1/account/sign-in-methods", undefined, {
    cookie: member.cookie,
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json<SignInMethods>();
}

function ownLinks(methods: SignInMethods): SsoLink[] {
  return methods.methods.flatMap((method) => (method.kind === "sso" ? [method.link] : []));
}

async function sessionOf(cookie: string): Promise<Record<string, unknown>> {
  return (await send("GET", "/api/v1/session", undefined, { cookie })).json();
}

/** The reasons of every `sign-in.failed` entry, in order. */
function failureReasons(): unknown[] {
  return auditEntries(family, "sign-in.failed").map((entry) =>
    "reason" in entry.details ? entry.details.reason : null,
  );
}

function lastFailureReason(): unknown {
  return lastAuditEntry(family, "sign-in.failed").details;
}

function sqlCount(sql: string, ...values: string[]): number {
  return family.database.sqlite.prepare<string[], { n: number }>(sql).get(...values)?.n ?? 0;
}

/** A Child signed in with their password, who links an identity. */
async function linkedChild(
  provider: SsoProvider,
  identity: FakeIdentity,
): Promise<SignedInTestMember> {
  const child = await family.makeSignedInMember({ role: "child" });
  await link(child, provider.id, identity);
  return child;
}

/** Starts confirming the member's sign-in, to go back to Settings afterwards. */
async function startConfirm(member: SignedInTestMember, providerId: string): Promise<Started> {
  return started(
    await send(
      "POST",
      "/api/v1/session/confirm/sso/start",
      { providerId, returnTo: "/settings?tab=sign-in" },
      { cookie: member.cookie },
    ),
  );
}

/** An admin's invitation for a Child: its token, from the link's fragment. */
async function invitationToken(admin: SignedInTestMember): Promise<string> {
  const response = await send(
    "POST",
    "/api/v1/invitations",
    { role: "child" },
    {
      cookie: admin.cookie,
    },
  );
  expect(response.statusCode, response.body).toBe(201);
  return new URL(response.json<{ url: string }>().url).hash.slice(1);
}

function startJoin(token: string, providerId: string, username = "newkid") {
  return send("POST", "/api/v1/invitations/accept/sso/start", {
    token,
    providerId,
    username,
    displayName: "New Kid",
  });
}

describe("Settings › Sign-in: SSO providers", () => {
  it("answers the next provider's id and redirect URI, a fresh id each time", async () => {
    const admin = await makeAdmin();

    const first = await send("GET", "/api/v1/settings/sso-providers", undefined, {
      cookie: admin.cookie,
    });
    const second = await send("GET", "/api/v1/settings/sso-providers", undefined, {
      cookie: admin.cookie,
    });

    const settings = first.json<SsoProvidersSettings>();
    expect(settings.providers).toEqual([]);
    expect(settings.newRedirectUri).toBe(
      `${family.origin}/api/v1/sso/${settings.newProviderId}/callback`,
    );
    expect(second.json<SsoProvidersSettings>().newProviderId).not.toBe(settings.newProviderId);
  });

  it("adds a generic OIDC provider after discovery, never answering or storing its secret plainly", async () => {
    const admin = await makeAdmin();

    const provider = await addProvider(admin);

    expect(fake.discovered).toEqual([ISSUER]);
    expect(provider).toMatchObject({
      kind: "oidc",
      name: "Family ID",
      issuer: ISSUER,
      clientId: "nothomealone",
      clientSecretSet: true,
      enabled: true,
      linkCount: 0,
      redirectUri: `${family.origin}/api/v1/sso/${provider.id}/callback`,
    });
    const listed = await send("GET", "/api/v1/settings/sso-providers", undefined, {
      cookie: admin.cookie,
    });
    expect(listed.json<SsoProvidersSettings>().providers).toEqual([provider]);
    expect(listed.body).not.toContain(CLIENT_SECRET);
    const row = family.database.sqlite
      .prepare<[], { client_secret_sealed: Buffer }>(
        "SELECT client_secret_sealed FROM sso_providers",
      )
      .get();
    expect(row?.client_secret_sealed.toString("latin1")).not.toContain(CLIENT_SECRET);
    expect(lastAuditEntry(family, "sso-provider.added")).toMatchObject({
      actor: { kind: "member", memberId: admin.member.id },
      details: { providerId: provider.id, kind: "oidc", name: "Family ID" },
    });
  });

  it("gives Google and GitHub their fixed issuers, without discovery", async () => {
    const admin = await makeAdmin();

    const google = await addProvider(admin, { kind: "google", issuer: undefined });
    const github = await addProvider(admin, { kind: "github", issuer: undefined });

    expect(google.issuer).toBe(GOOGLE_ISSUER);
    expect(github.issuer).toBe(GITHUB_ISSUER);
    expect(fake.discovered).toEqual([]);
  });

  it("refuses an issuer the family has already, and an id used already", async () => {
    const admin = await makeAdmin();
    const provider = await addProvider(admin);
    const { newProviderId } = (
      await send("GET", "/api/v1/settings/sso-providers", undefined, { cookie: admin.cookie })
    ).json<SsoProvidersSettings>();
    const body = {
      kind: "oidc",
      name: "Again",
      clientId: "other",
      clientSecret: "other-secret",
      enabled: true,
    };

    const sameIssuer = await send(
      "POST",
      "/api/v1/settings/sso-providers",
      { ...body, id: newProviderId, issuer: ISSUER },
      { cookie: admin.cookie },
    );
    const sameId = await send(
      "POST",
      "/api/v1/settings/sso-providers",
      { ...body, id: provider.id, issuer: "https://other.example.org" },
      { cookie: admin.cookie },
    );

    expectProblem(sameIssuer, 422, problemTypes.validationFailed);
    expect(sameIssuer.json<{ reasons: string[] }>().reasons[0]).toContain("Family ID");
    expectProblem(sameId, 422, problemTypes.validationFailed);
  });

  it("refuses an issuer whose discovery fails", async () => {
    const admin = await makeAdmin();
    fake.failingIssuers.add("https://broken.example.org");
    const { newProviderId } = (
      await send("GET", "/api/v1/settings/sso-providers", undefined, { cookie: admin.cookie })
    ).json<SsoProvidersSettings>();

    const response = await send(
      "POST",
      "/api/v1/settings/sso-providers",
      {
        id: newProviderId,
        kind: "oidc",
        name: "Broken",
        issuer: "https://broken.example.org",
        clientId: "x",
        clientSecret: "y",
        enabled: true,
      },
      { cookie: admin.cookie },
    );

    expectProblem(response, 422, problemTypes.ssoDiscoveryFailed);
    expect(sqlCount("SELECT count(*) AS n FROM sso_providers")).toBe(0);
  });

  it("allows a loopback http:// issuer outside production, never another http:// one", async () => {
    const admin = await makeAdmin();

    const loopback = await addProvider(admin, { issuer: "http://127.0.0.1:9400/realms/test" });
    const { newProviderId } = (
      await send("GET", "/api/v1/settings/sso-providers", undefined, { cookie: admin.cookie })
    ).json<SsoProvidersSettings>();
    const plain = await send(
      "POST",
      "/api/v1/settings/sso-providers",
      {
        id: newProviderId,
        kind: "oidc",
        name: "Plain",
        issuer: "http://id.example.org",
        clientId: "x",
        clientSecret: "y",
        enabled: true,
      },
      { cookie: admin.cookie },
    );

    expect(loopback.issuer).toBe("http://127.0.0.1:9400/realms/test");
    expectProblem(plain, 422, problemTypes.validationFailed);
  });

  it("refuses an issuer that is not a URL with a validation problem, not a server error", async () => {
    const admin = await makeAdmin();
    const { newProviderId } = (
      await send("GET", "/api/v1/settings/sso-providers", undefined, { cookie: admin.cookie })
    ).json<SsoProvidersSettings>();

    const response = await send(
      "POST",
      "/api/v1/settings/sso-providers",
      {
        id: newProviderId,
        kind: "oidc",
        name: "Broken",
        issuer: "not a url",
        clientId: "x",
        clientSecret: "y",
        enabled: true,
      },
      { cookie: admin.cookie },
    );

    expectProblem(response, 400, problemTypes.validationFailed);
  });

  it("changes a provider, naming the fields changed and never their values", async () => {
    const admin = await makeAdmin();
    const provider = await addProvider(admin);

    const response = await changeProvider(admin, provider, {
      name: "Our ID",
      clientSecret: "a-new-secret",
      enabled: false,
    });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({
      name: "Our ID",
      enabled: false,
      clientSecretSet: true,
    });
    expect(lastAuditEntry(family, "sso-provider.changed").details).toEqual({
      providerId: provider.id,
      kind: "oidc",
      name: "Our ID",
      fields: ["name", "clientSecret", "enabled"],
    });
  });

  it("locks the issuer and refuses removal while sign-ins are linked, but lets the provider be disabled", async () => {
    const admin = await makeAdmin();
    const provider = await addProvider(admin);
    await linkedChild(provider, { subject: "kid-1" });

    const issuer = await changeProvider(admin, provider, { issuer: "https://new.example.org" });
    const removed = await send(
      "DELETE",
      `/api/v1/settings/sso-providers/${provider.id}`,
      undefined,
      {
        cookie: admin.cookie,
      },
    );
    const disabled = await changeProvider(admin, provider, { enabled: false });

    expectProblem(issuer, 409, problemTypes.ssoIssuerLocked);
    expectProblem(removed, 409, problemTypes.ssoProviderInUse);
    expect(disabled.statusCode, disabled.body).toBe(200);
    expect(disabled.json()).toMatchObject({ enabled: false, linkCount: 1 });
  });

  it("changes the issuer of a provider no one is linked to, after discovery, and removes it", async () => {
    const admin = await makeAdmin();
    const provider = await addProvider(admin);

    const changed = await changeProvider(admin, provider, { issuer: "https://new.example.org" });
    const removed = await send(
      "DELETE",
      `/api/v1/settings/sso-providers/${provider.id}`,
      undefined,
      {
        cookie: admin.cookie,
      },
    );

    expect(changed.json()).toMatchObject({ issuer: "https://new.example.org" });
    expect(fake.discovered).toEqual([ISSUER, "https://new.example.org"]);
    expect(removed.statusCode).toBe(204);
    expect(lastAuditEntry(family, "sso-provider.removed").details).toMatchObject({
      providerId: provider.id,
    });
  });

  it("is for admins only, and their changes need a recent sign-in", async () => {
    const admin = await makeAdmin();
    const provider = await addProvider(admin);
    const parent = await family.makeSignedInMember({ role: "parent" });
    const stale = await family.makeSignedInMember({ role: "parent", isAdmin: true, recent: false });

    const byParent = await send("GET", "/api/v1/settings/sso-providers", undefined, {
      cookie: parent.cookie,
    });
    const byStaleAdmin = await changeProvider(stale, provider, { enabled: false });

    expectProblem(byParent, 403, problemTypes.forbidden);
    expectProblem(byStaleAdmin, 403, problemTypes.recentSignInRequired);
  });
});

const TENANT = "11111111-1111-4111-8111-111111111111";
const OTHER_TENANT = "22222222-2222-4222-8222-222222222222";
const MS_LOGIN = "https://login.microsoftonline.com";
const PERSONAL_ISSUER = `${MS_LOGIN}/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0`;
const TEMPLATE_ISSUER = `${MS_LOGIN}/{tenantid}/v2.0`;

function addMicrosoft(
  admin: SignedInTestMember,
  microsoftAccounts?: Record<string, unknown>,
): Promise<SsoProvider> {
  return addProvider(admin, {
    kind: "microsoft",
    name: "Microsoft",
    issuer: undefined,
    clientId: "ms-client",
    ...(microsoftAccounts === undefined ? {} : { microsoftAccounts }),
  });
}

describe("Settings › Sign-in: Facebook and Microsoft providers", () => {
  it("gives Facebook its fixed issuer, without discovery, and no Microsoft accounts", async () => {
    const facebook = await addProvider(await makeAdmin(), {
      kind: "facebook",
      name: "Facebook",
      issuer: undefined,
      clientId: "fb-app",
    });

    expect(facebook).toMatchObject({
      kind: "facebook",
      issuer: "https://www.facebook.com",
      clientId: "fb-app",
      microsoftAccounts: null,
      appleKey: null,
    });
    expect(fake.discovered).toEqual([]);
  });

  it("gives a Microsoft provider the issuer of each choice of accounts, without discovery", async () => {
    const admin = await makeAdmin();
    // Each is removed before the next, as a family's Microsoft providers may not overlap.
    const addAndRemove = async (microsoftAccounts?: Record<string, unknown>) => {
      const added = await addMicrosoft(admin, microsoftAccounts);
      const removed = await send(
        "DELETE",
        `/api/v1/settings/sso-providers/${added.id}`,
        undefined,
        {
          cookie: admin.cookie,
        },
      );
      expect(removed.statusCode).toBe(204);
      return added;
    };

    const byDefault = await addAndRemove();
    const everyone = await addAndRemove({ choice: "personal-and-work-or-school", tenantId: null });
    const organisation = await addAndRemove({
      choice: "one-organisation",
      tenantId: TENANT.toUpperCase(),
    });
    const personal = await addAndRemove({ choice: "personal", tenantId: null });

    expect(byDefault).toMatchObject({
      issuer: PERSONAL_ISSUER,
      microsoftAccounts: { choice: "personal", tenantId: null },
    });
    expect(personal).toMatchObject({
      issuer: PERSONAL_ISSUER,
      microsoftAccounts: { choice: "personal", tenantId: null },
    });
    expect(everyone).toMatchObject({
      issuer: TEMPLATE_ISSUER,
      microsoftAccounts: { choice: "personal-and-work-or-school", tenantId: null },
    });
    expect(organisation).toMatchObject({
      issuer: `${MS_LOGIN}/${TENANT}/v2.0`,
      microsoftAccounts: { choice: "one-organisation", tenantId: TENANT },
    });
    expect(fake.discovered).toEqual([]);
  });

  it("keeps a family's Microsoft providers from vouching for the same accounts", async () => {
    const admin = await makeAdmin();
    const personal = await addMicrosoft(admin);
    const organisation = await addMicrosoft(admin, {
      choice: "one-organisation",
      tenantId: TENANT,
    });
    const { newProviderId } = (
      await send("GET", "/api/v1/settings/sso-providers", undefined, { cookie: admin.cookie })
    ).json<SsoProvidersSettings>();

    const everyone = await send(
      "POST",
      "/api/v1/settings/sso-providers",
      {
        id: newProviderId,
        kind: "microsoft",
        name: "Everyone",
        clientId: "ms-client",
        clientSecret: CLIENT_SECRET,
        enabled: true,
        microsoftAccounts: { choice: "personal-and-work-or-school", tenantId: null },
      },
      { cookie: admin.cookie },
    );
    const organisationToEveryone = await changeProvider(admin, organisation, {
      microsoftAccounts: { choice: "personal-and-work-or-school", tenantId: null },
    });
    const organisationToPersonal = await changeProvider(admin, organisation, {
      microsoftAccounts: { choice: "personal", tenantId: null },
    });
    const organisationToAnother = await changeProvider(admin, organisation, {
      microsoftAccounts: { choice: "one-organisation", tenantId: OTHER_TENANT },
    });

    expectProblem(everyone, 422, problemTypes.validationFailed);
    expectProblem(organisationToEveryone, 422, problemTypes.validationFailed);
    expectProblem(organisationToPersonal, 422, problemTypes.validationFailed);
    expect(organisationToAnother.statusCode, organisationToAnother.body).toBe(200);
    expect(personal.issuer).toBe(PERSONAL_ISSUER);
  });

  it("needs a tenant ID for one organisation only", async () => {
    const admin = await makeAdmin();
    const { newProviderId } = (
      await send("GET", "/api/v1/settings/sso-providers", undefined, { cookie: admin.cookie })
    ).json<SsoProvidersSettings>();
    const add = (microsoftAccounts: Record<string, unknown>) =>
      send(
        "POST",
        "/api/v1/settings/sso-providers",
        {
          id: newProviderId,
          kind: "microsoft",
          name: "Microsoft",
          clientId: "ms-client",
          clientSecret: CLIENT_SECRET,
          enabled: true,
          microsoftAccounts,
        },
        { cookie: admin.cookie },
      );

    expectProblem(
      await add({ choice: "one-organisation", tenantId: null }),
      400,
      problemTypes.validationFailed,
    );
    expectProblem(
      await add({ choice: "personal", tenantId: TENANT }),
      400,
      problemTypes.validationFailed,
    );
    expectProblem(
      await add({ choice: "one-organisation", tenantId: "contoso.onmicrosoft.com" }),
      400,
      problemTypes.validationFailed,
    );
    expect(sqlCount("SELECT count(*) AS n FROM sso_providers")).toBe(0);
  });

  it("changes a Microsoft provider's accounts while no one is linked, and locks them once someone is", async () => {
    const admin = await makeAdmin();
    const provider = await addMicrosoft(admin);

    const changed = await changeProvider(admin, provider, {
      microsoftAccounts: { choice: "one-organisation", tenantId: TENANT },
    });
    expect(changed.statusCode, changed.body).toBe(200);
    expect(changed.json()).toMatchObject({
      issuer: `${MS_LOGIN}/${TENANT}/v2.0`,
      microsoftAccounts: { choice: "one-organisation", tenantId: TENANT },
    });
    expect(lastAuditEntry(family, "sso-provider.changed").details).toMatchObject({
      fields: ["issuer"],
    });
    expect(fake.discovered).toEqual([]);

    await linkedChild(changed.json<SsoProvider>(), { subject: "kid-1" });
    const locked = await changeProvider(admin, changed.json<SsoProvider>(), {
      microsoftAccounts: { choice: "personal-and-work-or-school", tenantId: null },
    });
    const same = await changeProvider(admin, changed.json<SsoProvider>(), {
      microsoftAccounts: { choice: "one-organisation", tenantId: TENANT },
    });

    expectProblem(locked, 409, problemTypes.ssoIssuerLocked);
    expect(same.statusCode, same.body).toBe(200);
  });

  it("refuses Microsoft accounts for another kind, and a new issuer for Facebook or Microsoft", async () => {
    const admin = await makeAdmin();
    const oidc = await addProvider(admin);
    const microsoft = await addMicrosoft(admin);
    const facebook = await addProvider(admin, { kind: "facebook", issuer: undefined });

    const accountsOfOidc = await changeProvider(admin, oidc, {
      microsoftAccounts: { choice: "personal", tenantId: null },
    });
    const microsoftIssuer = await changeProvider(admin, microsoft, {
      issuer: "https://id.example.net",
    });
    const facebookIssuer = await changeProvider(admin, facebook, {
      issuer: "https://id.example.net",
    });

    expectProblem(accountsOfOidc, 422, problemTypes.validationFailed);
    expectProblem(microsoftIssuer, 422, problemTypes.validationFailed);
    expectProblem(facebookIssuer, 422, problemTypes.validationFailed);
  });

  it("locks a Facebook or Microsoft provider's client ID while sign-ins are linked, never another kind's", async () => {
    const admin = await makeAdmin();
    const facebook = await addProvider(admin, {
      kind: "facebook",
      issuer: undefined,
      clientId: "fb-app",
    });
    const microsoft = await addMicrosoft(admin);
    const unlinked = await addMicrosoft(admin, { choice: "one-organisation", tenantId: TENANT });
    const google = await addProvider(admin, { kind: "google", issuer: undefined });
    const github = await addProvider(admin, { kind: "github", issuer: undefined });
    const oidc = await addProvider(admin);
    for (const provider of [facebook, microsoft, google, github, oidc]) {
      await linkedChild(provider, { subject: `kid-of-${provider.id}` });
    }

    for (const provider of [facebook, microsoft]) {
      const response = await changeProvider(admin, provider, { clientId: "another-client" });
      expectProblem(response, 409, problemTypes.ssoClientIdLocked);
      const disabled = await changeProvider(admin, provider, { enabled: false });
      expect(disabled.statusCode, disabled.body).toBe(200);
    }
    for (const provider of [unlinked, google, github, oidc]) {
      const response = await changeProvider(admin, provider, { clientId: "another-client" });
      expect(response.statusCode, response.body).toBe(200);
      expect(response.json()).toMatchObject({ clientId: "another-client" });
    }
  });

  it("sends a nonce to Microsoft, which has an ID token, and none to Facebook", async () => {
    const admin = await makeAdmin();
    const facebook = await addProvider(admin, { kind: "facebook", issuer: undefined });
    const microsoft = await addMicrosoft(admin);

    expect(new URL((await startSignIn(facebook.id)).url).searchParams.get("nonce")).toBeNull();
    expect(new URL((await startSignIn(microsoft.id)).url).searchParams.get("nonce")).not.toBeNull();
  });

  it("signs in through a provider open to every tenant on the tenant's own issuer", async () => {
    const admin = await makeAdmin();
    const provider = await addMicrosoft(admin, {
      choice: "personal-and-work-or-school",
      tenantId: null,
    });
    const tenantIssuer = `${MS_LOGIN}/${TENANT}/v2.0`;
    const child = await linkedChild(provider, {
      subject: "kid-ms",
      issuer: tenantIssuer,
      email: "kid@school.example",
    });

    expect(
      family.database.sqlite.prepare<[], { issuer: string }>("SELECT issuer FROM sso_links").get()
        ?.issuer,
    ).toBe(tenantIssuer);
    const signedIn = await signInWith(provider.id, { subject: "kid-ms", issuer: tenantIssuer });
    expectRedirect(signedIn, "/");
    expect(lastAuditEntry(family, "sign-in.succeeded")).toMatchObject({
      targetMemberId: child.member.id,
    });

    // The same subject at another tenant is another identity.
    const otherTenant = await signInWith(provider.id, {
      subject: "kid-ms",
      issuer: `${MS_LOGIN}/${OTHER_TENANT}/v2.0`,
    });
    expectRedirect(otherTenant, SIGN_IN_FAILED);
    // An issuer that isn't a tenant's of Microsoft's is the provider's error.
    const foreign = await signInWith(provider.id, {
      subject: "kid-ms",
      issuer: "https://login.example.org/11111111-1111-4111-8111-111111111111/v2.0",
    });
    expectRedirect(foreign, SIGN_IN_FAILED);
    expect(failureReasons().slice(-2)).toEqual(["unknown-identity", "provider-error"]);
  });

  it("refuses a tenant's issuer at a provider of one organisation or personal accounts", async () => {
    const admin = await makeAdmin();
    const personal = await addMicrosoft(admin);
    const child = await family.makeSignedInMember({ role: "child" });
    const start = await started(
      await send(
        "POST",
        "/api/v1/account/sso-links/start",
        { providerId: personal.id },
        {
          cookie: child.cookie,
        },
      ),
    );

    const response = await roundTrip(personal.id, start, {
      subject: "kid-ms",
      issuer: `${MS_LOGIN}/${TENANT}/v2.0`,
    });

    expect(response.statusCode).toBe(303);
    expect(ownLinks(await ownMethods(child))).toEqual([]);
  });
});

/** A Sign in with Apple private key as Apple's .p8 file holds it, or another curve's. */
function privateKeyPem(namedCurve: "P-256" | "P-384" = "P-256"): string {
  return generateKeyPairSync("ec", { namedCurve })
    .privateKey.export({ type: "pkcs8", format: "pem" })
    .toString();
}

function addApple(
  admin: SignedInTestMember,
  details: Record<string, unknown> = {},
): Promise<SsoProvider> {
  return addProvider(admin, {
    kind: "apple",
    name: "Apple",
    issuer: undefined,
    clientId: "org.example.home.signin",
    clientSecret: privateKeyPem(),
    appleKey: { teamId: "TEAM123456", keyId: "KEY1234567" },
    ...details,
  });
}

/** Apple posts its answer from its own page: a cross-site form, with no cookie and no app header. */
function postAnswer(providerId: string, fields: Record<string, string>) {
  return family.app.inject({
    method: "POST",
    url: `/api/v1/sso/${providerId}/callback`,
    headers: {
      origin: APPLE_ISSUER,
      "sec-fetch-site": "cross-site",
      "content-type": "application/x-www-form-urlencoded",
    },
    payload: new URLSearchParams(fields).toString(),
    remoteAddress: family.nextAddress(),
  });
}

/** The callback the browser is sent to after a post, as `callback` would send it there. */
function followPosted(location: string, flowCookie: string): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method: "GET",
    url: location,
    headers: { cookie: flowCookie },
    remoteAddress: family.nextAddress(),
  });
}

/** Where the post sends the browser, and the reference it gives, if any. */
function postedLocationOf(response: LightMyRequestResponse, providerId: string) {
  expect(response.statusCode, response.body).toBe(303);
  const location = String(response.headers.location);
  const url = new URL(location, "http://instance.invalid");
  expect(url.pathname).toBe(`/api/v1/sso/${providerId}/callback`);
  return { location, posted: url.searchParams.get("posted") };
}

describe("Settings › Sign-in: Apple providers", () => {
  it("gives Apple its fixed issuer, without discovery, and answers its team and key, never the private key", async () => {
    const admin = await makeAdmin();
    const oidc = await addProvider(admin);
    const privateKey = privateKeyPem();

    const apple = await addApple(admin, {
      clientSecret: privateKey,
      appleKey: { teamId: "team123456", keyId: "key1234567" },
    });

    expect(apple).toMatchObject({
      kind: "apple",
      issuer: APPLE_ISSUER,
      clientId: "org.example.home.signin",
      clientSecretSet: true,
      microsoftAccounts: null,
      appleKey: { teamId: "TEAM123456", keyId: "KEY1234567" },
    });
    expect(fake.discovered).toEqual([ISSUER]);
    const settings = await send("GET", "/api/v1/settings/sso-providers", undefined, {
      cookie: admin.cookie,
    });
    expect(settings.body).not.toContain("PRIVATE KEY");
    expect(
      Object.fromEntries(
        settings.json<SsoProvidersSettings>().providers.map((each) => [each.id, each.appleKey]),
      ),
    ).toEqual({
      [oidc.id]: null,
      [apple.id]: { teamId: "TEAM123456", keyId: "KEY1234567" },
    });
    expect(fake.secrets.has(privateKey)).toBe(false);
    const start = await startSignIn(apple.id);
    expect(fake.secrets.has(privateKey)).toBe(true);
    expect(new URL(start.url).searchParams.get("nonce")).not.toBeNull();
  });

  it("refuses a private key that isn't a P-256 key, or a team and key on another kind", async () => {
    const admin = await makeAdmin();
    const { newProviderId } = (
      await send("GET", "/api/v1/settings/sso-providers", undefined, { cookie: admin.cookie })
    ).json<SsoProvidersSettings>();
    const addWith = (clientSecret: string) =>
      send(
        "POST",
        "/api/v1/settings/sso-providers",
        {
          id: newProviderId,
          kind: "apple",
          name: "Apple",
          clientId: "org.example.home.signin",
          clientSecret,
          appleKey: { teamId: "TEAM123456", keyId: "KEY1234567" },
          enabled: true,
        },
        { cookie: admin.cookie },
      );

    expectProblem(await addWith(privateKeyPem("P-384")), 422, problemTypes.validationFailed);
    expectProblem(await addWith("not a key"), 422, problemTypes.validationFailed);
    const oidc = await addProvider(admin);
    expectProblem(
      await changeProvider(admin, oidc, {
        appleKey: { teamId: "TEAM123456", keyId: "KEY1234567" },
      }),
      422,
      problemTypes.validationFailed,
    );
    const apple = await addApple(admin);
    expectProblem(
      await changeProvider(admin, apple, { clientSecret: privateKeyPem("P-384") }),
      422,
      problemTypes.validationFailed,
    );
  });

  it("takes a new Key ID only with its private key, audited as the client secret", async () => {
    const admin = await makeAdmin();
    const apple = await addApple(admin);

    const withoutKey = await changeProvider(admin, apple, {
      appleKey: { teamId: "TEAM123456", keyId: "NEWKEY1234" },
    });
    const withKey = await changeProvider(admin, apple, {
      appleKey: { teamId: "TEAM123456", keyId: "NEWKEY1234" },
      clientSecret: privateKeyPem(),
    });

    expectProblem(withoutKey, 422, problemTypes.validationFailed);
    expect(withKey.statusCode, withKey.body).toBe(200);
    expect(withKey.json()).toMatchObject({
      appleKey: { teamId: "TEAM123456", keyId: "NEWKEY1234" },
    });
    expect(lastAuditEntry(family, "sso-provider.changed").details).toMatchObject({
      providerId: apple.id,
      fields: ["clientSecret"],
    });
  });

  it("locks the Team ID while sign-ins are linked, never the Services ID", async () => {
    const admin = await makeAdmin();
    const apple = await addApple(admin);
    const newTeam = { appleKey: { teamId: "TEAM654321", keyId: "KEY1234567" } };

    const unlinked = await changeProvider(admin, apple, newTeam);
    expect(unlinked.statusCode, unlinked.body).toBe(200);
    expect(lastAuditEntry(family, "sso-provider.changed").details).toMatchObject({
      fields: ["clientId"],
    });
    await linkedChild(apple, { subject: "001234.apple-kid" });

    const locked = await changeProvider(admin, apple, {
      appleKey: { teamId: "TEAM123456", keyId: "KEY1234567" },
    });
    const servicesId = await changeProvider(admin, apple, { clientId: "org.example.other" });

    expectProblem(locked, 409, problemTypes.ssoTeamIdLocked);
    expect(servicesId.statusCode, servicesId.body).toBe(200);
    expect(servicesId.json()).toMatchObject({
      clientId: "org.example.other",
      appleKey: { teamId: "TEAM654321", keyId: "KEY1234567" },
    });
  });
});

describe("Apple's posted answer (form_post)", () => {
  it("takes the cross-site post without a cookie, and completes the flow on the callback with it", async () => {
    const apple = await addApple(await makeAdmin());
    const child = await linkedChild(apple, { subject: "001234.apple-kid" });
    const start = await startSignIn(apple.id);
    const answer = fake.authorize(start.url, { subject: "001234.apple-kid" });

    const post = await postAnswer(apple.id, {
      ...answer,
      user: JSON.stringify({ name: { firstName: "Kid", lastName: "Doe" } }),
    });

    const { location, posted } = postedLocationOf(post, apple.id);
    expect(posted).toMatch(/^[\w-]{43}$/);
    expect(post.headers["set-cookie"]).toBeUndefined();
    const completed = await followPosted(location, start.cookie);
    expectRedirect(completed, "/");
    expect(lastAuditEntry(family, "sign-in.succeeded")).toMatchObject({
      targetMemberId: child.member.id,
      details: { method: "sso", providerId: apple.id },
    });
    // Neither the code nor the reference is any good a second time.
    expectRedirect(await followPosted(location, start.cookie), SIGN_IN_FAILED);
    expect(lastFailureReason()).toMatchObject({ reason: "flow-invalid" });
  });

  it("keeps one answer per flow, and fails a wrong reference as an invalid flow", async () => {
    const apple = await addApple(await makeAdmin());
    await linkedChild(apple, { subject: "001234.apple-kid" });
    const start = await startSignIn(apple.id);
    const answer = fake.authorize(start.url, { subject: "001234.apple-kid" });

    const first = postedLocationOf(await postAnswer(apple.id, answer), apple.id);
    const second = postedLocationOf(await postAnswer(apple.id, answer), apple.id);
    const wrong = await followPosted(
      `/api/v1/sso/${apple.id}/callback?posted=${"A".repeat(43)}`,
      start.cookie,
    );

    expect(first.posted).not.toBeNull();
    expect(second.posted).toBeNull();
    expectRedirect(wrong, SIGN_IN_FAILED);
    expect(lastFailureReason()).toMatchObject({ reason: "flow-invalid" });
    // The flow was used up by the wrong reference.
    expectRedirect(await followPosted(first.location, start.cookie), SIGN_IN_FAILED);
  });

  it("sends a post for no open flow to the callback without a reference, which fails", async () => {
    const apple = await addApple(await makeAdmin());
    const start = await startSignIn(apple.id);

    const post = await postAnswer(apple.id, { code: "a-code", state: "no-such-state" });

    const { location, posted } = postedLocationOf(post, apple.id);
    expect(posted).toBeNull();
    expectRedirect(await followPosted(location, start.cookie), SIGN_IN_FAILED);
    expect(lastFailureReason()).toMatchObject({ reason: "flow-invalid" });
  });

  it("brings a refusal Apple posted back to the flow as the provider's error", async () => {
    const apple = await addApple(await makeAdmin());
    const start = await startSignIn(apple.id);
    const state = new URL(start.url).searchParams.get("state") ?? "";

    const post = await postAnswer(apple.id, { error: "user_cancelled_authorize", state });

    const { location } = postedLocationOf(post, apple.id);
    expectRedirect(await followPosted(location, start.cookie), SIGN_IN_FAILED);
    expect(lastFailureReason()).toMatchObject({ reason: "provider-error" });
  });

  it("refuses a post of another media type", async () => {
    const apple = await addApple(await makeAdmin());

    const response = await family.app.inject({
      method: "POST",
      url: `/api/v1/sso/${apple.id}/callback`,
      headers: { origin: APPLE_ISSUER, "content-type": "application/json" },
      payload: JSON.stringify({ code: "c", state: "s" }),
      remoteAddress: family.nextAddress(),
    });

    expect(response.statusCode).toBe(415);
  });
});

describe("GET /api/v1/sso/providers", () => {
  it("answers anyone the enabled providers only", async () => {
    const admin = await makeAdmin();
    const enabled = await addProvider(admin);
    await addProvider(admin, { kind: "github", issuer: undefined, name: "GitHub", enabled: false });

    const response = await send("GET", "/api/v1/sso/providers");

    expect(response.json()).toEqual({
      providers: [{ id: enabled.id, kind: "oidc", name: "Family ID" }],
      googleAccountSignIn: false,
    });
  });
});

describe("starting a flow", () => {
  it("sets the flow's Lax cookie for 10 minutes and answers the provider's page", async () => {
    const provider = await addProvider(await makeAdmin());

    const response = await send("POST", `/api/v1/sso/${provider.id}/start`, {});

    expect(response.statusCode, response.body).toBe(200);
    const url = new URL(response.json<{ url: string }>().url);
    expect(url.searchParams.get("redirect_uri")).toBe(provider.redirectUri);
    expect(url.searchParams.get("client_id")).toBe("nothomealone");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("nonce")).not.toBeNull();
    expect(response.cookies.find((each) => each.name === SSO_FLOW_COOKIE)).toMatchObject({
      secure: true,
      httpOnly: true,
      sameSite: "Lax",
      path: "/",
      maxAge: 600,
    });
    const flow = family.database.sqlite
      .prepare<[], { code_verifier_sealed: Buffer }>("SELECT code_verifier_sealed FROM sso_flows")
      .get();
    expect(flow?.code_verifier_sealed.length).toBeGreaterThan(43);
  });

  it("sends no nonce to GitHub, which has no ID token", async () => {
    const github = await addProvider(await makeAdmin(), { kind: "github", issuer: undefined });

    const start = await startSignIn(github.id);

    expect(new URL(start.url).searchParams.get("nonce")).toBeNull();
  });

  it("is not-found for a disabled or unknown provider", async () => {
    const admin = await makeAdmin();
    const disabled = await addProvider(admin, { enabled: false });

    const response = await send("POST", `/api/v1/sso/${disabled.id}/start`, {});
    const unknown = await send("POST", `/api/v1/sso/${crypto.randomUUID()}/start`, {});

    expectProblem(response, 404, problemTypes.notFound);
    expectProblem(unknown, 404, problemTypes.notFound);
  });

  it("refuses a return path to another site", async () => {
    const provider = await addProvider(await makeAdmin());

    const response = await send("POST", `/api/v1/sso/${provider.id}/start`, {
      returnTo: "//evil.example/",
    });

    expectProblem(response, 400, problemTypes.validationFailed);
  });
});

describe("signing in with SSO", () => {
  it("signs the linked member in on (issuer, subject), sets the session and goes back", async () => {
    const provider = await addProvider(await makeAdmin());
    const child = await linkedChild(provider, { subject: "kid-1", email: "kid@example.org" });

    const response = await signInWith(
      provider.id,
      { subject: "kid-1" },
      { sharedDevice: true, returnTo: "/lists?open=1" },
    );

    expectRedirect(response, "/lists?open=1");
    const token = sessionTokenOf(response);
    if (token === undefined) throw new Error("No session cookie");
    expect(response.cookies.find((each) => each.name === SESSION_COOKIE)).toMatchObject({
      sameSite: "Strict",
      httpOnly: true,
      secure: true,
    });
    expect(await sessionOf(sessionCookieHeader(token))).toMatchObject({
      signedIn: true,
      sharedDevice: true,
      member: { id: child.member.id },
    });
    expect(lastAuditEntry(family, "sign-in.succeeded")).toMatchObject({
      targetMemberId: child.member.id,
      details: { method: "sso", providerId: provider.id, sharedDevice: true },
    });
    expect(ownLinks(await ownMethods(child))[0]?.lastUsedAt).not.toBeNull();
  });

  it("refreshes the link's email and whether it's verified at each sign-in, still matching on the subject", async () => {
    const provider = await addProvider(await makeAdmin());
    const child = await linkedChild(provider, { subject: "kid-1", email: "kid@example.org" });
    expect(ownLinks(await ownMethods(child))[0]).toMatchObject({
      email: "kid@example.org",
      emailVerified: false,
    });

    expectRedirect(
      await signInWith(provider.id, {
        subject: "kid-1",
        email: " Kid.New@Example.org ",
        emailVerified: true,
      }),
      "/",
    );
    expect(ownLinks(await ownMethods(child))[0]).toMatchObject({
      email: "kid.new@example.org",
      emailVerified: true,
    });

    expectRedirect(await signInWith(provider.id, { subject: "kid-1" }), "/");
    expect(ownLinks(await ownMethods(child))[0]).toMatchObject({
      email: null,
      emailVerified: false,
    });
  });

  it("refreshes the link's email when the member confirms a sign-in with it", async () => {
    const provider = await addProvider(await makeAdmin());
    const child = await linkedChild(provider, { subject: "kid-1", email: "kid@example.org" });

    const response = await roundTrip(provider.id, await startConfirm(child, provider.id), {
      subject: "kid-1",
      email: "kid@example.org",
      emailVerified: true,
    });

    expectRedirect(response, "/settings?tab=sign-in");
    const token = sessionTokenOf(response);
    if (token === undefined) throw new Error("No session cookie");
    expect(ownLinks(await ownMethods({ cookie: sessionCookieHeader(token) }))[0]).toMatchObject({
      email: "kid@example.org",
      emailVerified: true,
    });
  });

  it("goes home without a return path", async () => {
    const provider = await addProvider(await makeAdmin());
    await linkedChild(provider, { subject: "kid-1" });

    expectRedirect(await signInWith(provider.id, { subject: "kid-1" }), "/");
  });

  it("never matches on the email: another subject with the member's email is unknown", async () => {
    const provider = await addProvider(await makeAdmin());
    const child = await linkedChild(provider, { subject: "kid-1", email: "kid@example.org" });
    await send(
      "PUT",
      "/api/v1/account/email",
      { email: "kid@example.org" },
      {
        cookie: child.cookie,
      },
    );

    const response = await signInWith(provider.id, {
      subject: "someone-else",
      email: "kid@example.org",
    });

    expectRedirect(response, SIGN_IN_FAILED);
    expect(sessionTokenOf(response)).toBeUndefined();
    expect(lastFailureReason()).toEqual({
      method: "sso",
      providerId: provider.id,
      reason: "unknown-identity",
    });
  });

  it("refuses a replayed callback: a flow works once", async () => {
    const provider = await addProvider(await makeAdmin());
    await linkedChild(provider, { subject: "kid-1" });
    const start = await startSignIn(provider.id);
    const query = fake.authorize(start.url, { subject: "kid-1" });

    expectRedirect(await callback(provider.id, query, start.cookie), "/");
    const replay = await callback(provider.id, query, start.cookie);

    expectRedirect(replay, SIGN_IN_FAILED);
    expect(sessionTokenOf(replay)).toBeUndefined();
    expect(lastFailureReason()).toMatchObject({ reason: "flow-invalid" });
  });

  it("refuses a flow after its 10 minutes", async () => {
    const provider = await addProvider(await makeAdmin());
    await linkedChild(provider, { subject: "kid-1" });
    const start = await startSignIn(provider.id);
    const query = fake.authorize(start.url, { subject: "kid-1" });

    family.clock.advance({ minutes: 10 });
    const response = await callback(provider.id, query, start.cookie);

    expectRedirect(response, SIGN_IN_FAILED);
    expect(lastFailureReason()).toMatchObject({ reason: "flow-invalid" });
  });

  it("refuses a flow at another provider's callback, a callback without the cookie, and a wrong state", async () => {
    const admin = await makeAdmin();
    const provider = await addProvider(admin);
    const other = await addProvider(admin, { kind: "github", issuer: undefined });
    await linkedChild(provider, { subject: "kid-1" });

    const first = await startSignIn(provider.id);
    const atOther = await callback(
      other.id,
      fake.authorize(first.url, { subject: "kid-1" }),
      first.cookie,
    );
    const second = await startSignIn(provider.id);
    const noCookie = await callback(
      provider.id,
      fake.authorize(second.url, { subject: "kid-1" }),
      undefined,
    );
    const third = await startSignIn(provider.id);
    const { code } = fake.authorize(third.url, { subject: "kid-1" });
    const wrongState = await callback(provider.id, { code, state: "forged" }, third.cookie);

    for (const response of [atOther, noCookie, wrongState]) {
      expectRedirect(response, SIGN_IN_FAILED);
      expect(sessionTokenOf(response)).toBeUndefined();
    }
    expect(failureReasons()).toEqual(["flow-invalid", "flow-invalid", "flow-invalid"]);
  });

  it("answers a disabled provider, a disabled member and a provider's refusal the same way", async () => {
    const admin = await makeAdmin();
    const provider = await addProvider(admin);
    const child = await linkedChild(provider, { subject: "kid-1" });
    await linkedChild(provider, { subject: "kid-2" });

    const refused = await startSignIn(provider.id);
    const byProvider = await callback(
      provider.id,
      { error: "access_denied", state: new URL(refused.url).searchParams.get("state") ?? "" },
      refused.cookie,
    );
    await send(
      "PUT",
      `/api/v1/members/${child.member.id}/disabled`,
      { disabled: true },
      {
        cookie: admin.cookie,
      },
    );
    const memberDisabled = await signInWith(provider.id, { subject: "kid-1" });
    const start = await startSignIn(provider.id);
    await changeProvider(admin, provider, { enabled: false });
    const providerDisabled = await roundTrip(provider.id, start, { subject: "kid-2" });

    for (const response of [byProvider, memberDisabled, providerDisabled]) {
      expectRedirect(response, SIGN_IN_FAILED);
      expect(sessionTokenOf(response)).toBeUndefined();
    }
    expect(failureReasons()).toEqual(["provider-error", "member-disabled", "provider-disabled"]);
    expect(lastAuditEntry(family, "sign-in.failed").outcome).toBe("failed");
  });

  it("counts failed callbacks against the address, like failed passwords", async () => {
    const provider = await addProvider(await makeAdmin());
    const remoteAddress = family.nextAddress();

    const limit = DEFAULT_SECURITY_SETTINGS.signInFailuresPerMinute;
    for (let failures = 0; failures < limit; failures += 1) {
      const start = await startSignIn(provider.id, {}, { remoteAddress });
      await callback(
        provider.id,
        fake.authorize(start.url, { subject: "nobody" }),
        start.cookie,
        remoteAddress,
      );
    }
    const refused = await send("POST", `/api/v1/sso/${provider.id}/start`, {}, { remoteAddress });

    expectProblem(refused, 429, problemTypes.rateLimited);
    expect(lastAuditEntry(family, "sign-in.rate-limited").details).toMatchObject({
      limit: "address",
    });
  });

  it("asks a member with a second factor for their code, then records the sign-in as SSO", async () => {
    const admin = await makeAdmin();
    const provider = await addProvider(admin);
    await link(admin, provider.id, { subject: "admin-1" });

    const response = await signInWith(provider.id, { subject: "admin-1" });

    expectRedirect(response, "/sign-in");
    expect(sessionTokenOf(response)).toBeUndefined();
    const challengeToken = challengeTokenOf(response);
    if (challengeToken === undefined) throw new Error("No challenge cookie");
    expect(response.cookies.find((each) => each.name === CHALLENGE_COOKIE)).toMatchObject({
      sameSite: "Strict",
    });
    const cookie = challengeCookieHeader(challengeToken);
    expect(await sessionOf(cookie)).toMatchObject({
      signedIn: false,
      secondFactorPending: { methods: ["totp", "recovery-code"] },
    });
    family.clock.advance({ ms: 30_000 });
    const verified = await send(
      "POST",
      "/api/v1/session/second-factor",
      { method: "totp", code: currentTotpCode(admin.secondFactor?.setupKey ?? "", family.clock) },
      { cookie },
    );
    expect(verified.statusCode, verified.body).toBe(200);
    expect(lastAuditEntry(family, "sign-in.succeeded").details).toMatchObject({
      method: "sso",
      providerId: provider.id,
      secondFactor: "totp",
    });
  });
});

describe("linking an SSO sign-in", () => {
  it("links the identity, which Sign-in methods lists with the provider's email", async () => {
    const provider = await addProvider(await makeAdmin());
    const child = await family.makeSignedInMember({ role: "child" });

    await link(child, provider.id, { subject: "kid-1", email: "kid@example.org" });

    const methods = await ownMethods(child);
    expect(methods.methods[0]).toEqual({ kind: "password" });
    expect(ownLinks(methods)).toEqual([
      {
        id: expect.any(String),
        providerId: provider.id,
        providerKind: "oidc",
        providerName: "Family ID",
        providerEnabled: true,
        email: "kid@example.org",
        emailVerified: false,
        createdAt: family.clock.now().toISOString(),
        lastUsedAt: null,
      },
    ]);
    expect(lastAuditEntry(family, "sso-link.added")).toMatchObject({
      actor: { kind: "member", memberId: child.member.id },
      targetMemberId: child.member.id,
      details: { linkId: ownLinks(methods)[0]?.id, providerId: provider.id },
    });
  });

  it("marks the link's email verified only when the provider says so, Google's too", async () => {
    const admin = await makeAdmin();
    const oidc = await addProvider(admin);
    const google = await addProvider(admin, { kind: "google", issuer: undefined });
    const child = await family.makeSignedInMember({ role: "child" });
    const other = await family.makeSignedInMember({ role: "child" });

    await link(child, oidc.id, { subject: "kid-1", email: "Kid@Example.org", emailVerified: true });
    await link(child, google.id, { subject: "kid-g", email: "kid@gmail.com", emailVerified: true });
    // Google's email counts only as its claim says, as any provider's does.
    await link(other, google.id, { subject: "other-g", email: "other@example.org" });

    expect(
      ownLinks(await ownMethods(child)).map((each) => [
        each.providerId,
        each.email,
        each.emailVerified,
      ]),
    ).toEqual(
      expect.arrayContaining([
        [oidc.id, "kid@example.org", true],
        [google.id, "kid@gmail.com", true],
      ]),
    );
    expect(ownLinks(await ownMethods(other))[0]).toMatchObject({
      email: "other@example.org",
      emailVerified: false,
    });
  });

  it("refuses an identity linked to anyone already", async () => {
    const provider = await addProvider(await makeAdmin());
    await linkedChild(provider, { subject: "kid-1" });
    const other = await family.makeSignedInMember({ role: "child" });

    const start = await started(
      await send(
        "POST",
        "/api/v1/account/sso-links/start",
        { providerId: provider.id },
        {
          cookie: other.cookie,
        },
      ),
    );
    const response = await roundTrip(provider.id, start, { subject: "kid-1" });

    expectRedirect(response, "/account/sign-in-methods?error=already-linked");
    expect(ownLinks(await ownMethods(other))).toEqual([]);
  });

  it("needs a recent sign-in to start", async () => {
    const provider = await addProvider(await makeAdmin());
    const stale = await family.makeSignedInMember({ role: "child", recent: false });

    const response = await send(
      "POST",
      "/api/v1/account/sso-links/start",
      { providerId: provider.id },
      { cookie: stale.cookie },
    );

    expectProblem(response, 403, problemTypes.recentSignInRequired);
  });

  it("goes back with sso-failed when the provider refuses", async () => {
    const provider = await addProvider(await makeAdmin());
    const child = await family.makeSignedInMember({ role: "child" });
    const start = await started(
      await send(
        "POST",
        "/api/v1/account/sso-links/start",
        { providerId: provider.id },
        {
          cookie: child.cookie,
        },
      ),
    );

    const response = await callback(
      provider.id,
      { error: "access_denied", state: new URL(start.url).searchParams.get("state") ?? "" },
      start.cookie,
    );

    expectRedirect(response, "/account/sign-in-methods?error=sso-failed");
  });

  it("lists a link to a disabled provider, which still counts", async () => {
    const admin = await makeAdmin();
    const provider = await addProvider(admin);
    const child = await linkedChild(provider, { subject: "kid-1" });
    await changeProvider(admin, provider, { enabled: false });

    expect(ownLinks(await ownMethods(child))[0]?.providerEnabled).toBe(false);
  });
});

describe("confirming a sign-in with SSO", () => {
  it("renews the session's recent sign-in under a new token and goes back", async () => {
    const provider = await addProvider(await makeAdmin());
    const child = await linkedChild(provider, { subject: "kid-1" });
    family.clock.advance({ minutes: 11 });

    const response = await roundTrip(provider.id, await startConfirm(child, provider.id), {
      subject: "kid-1",
    });

    expectRedirect(response, "/settings?tab=sign-in");
    const token = sessionTokenOf(response);
    if (token === undefined) throw new Error("No session cookie");
    const session = await sessionOf(sessionCookieHeader(token));
    expect(new Date(String(session["recentSignInUntil"])).getTime()).toBeGreaterThan(
      family.clock.now().getTime(),
    );
    expect(await sessionOf(child.cookie)).toMatchObject({ signedIn: false });
    expect(lastAuditEntry(family, "sign-in.confirmed")).toMatchObject({
      outcome: "succeeded",
      details: { method: "sso", providerId: provider.id },
    });
  });

  it("refuses someone else's identity", async () => {
    const provider = await addProvider(await makeAdmin());
    await linkedChild(provider, { subject: "kid-1" });
    const other = await linkedChild(provider, { subject: "kid-2" });

    const response = await roundTrip(provider.id, await startConfirm(other, provider.id), {
      subject: "kid-1",
    });

    expectRedirect(response, "/settings?tab=sign-in&error=not-linked");
    expect(sessionTokenOf(response)).toBeUndefined();
    expect(lastAuditEntry(family, "sign-in.confirmed")).toMatchObject({ outcome: "failed" });
  });
});

describe("joining with SSO", () => {
  it("makes the member with the invitation's role and no password, links them and signs them in", async () => {
    const admin = await makeAdmin();
    const provider = await addProvider(admin);
    const token = await invitationToken(admin);

    const response = await roundTrip(
      provider.id,
      await started(await startJoin(token, provider.id)),
      {
        subject: "new-1",
      },
    );

    expectRedirect(response, "/join?joined=true");
    const session = sessionTokenOf(response);
    if (session === undefined) throw new Error("No session cookie");
    const cookie = sessionCookieHeader(session);
    expect(await sessionOf(cookie)).toMatchObject({
      signedIn: true,
      member: { username: "newkid", displayName: "New Kid", role: "child", isAdmin: false },
    });
    const methods = await ownMethods({ cookie });
    expect(methods.methods).toHaveLength(1);
    expect(methods.methods[0]?.kind).toBe("sso");
    expect(
      sqlCount(
        "SELECT count(*) AS n FROM members WHERE username = 'newkid' AND password_hash IS NULL",
      ),
    ).toBe(1);
    expect(sqlCount("SELECT count(*) AS n FROM invitations WHERE used_at IS NOT NULL")).toBe(1);
    expect(lastAuditEntry(family, "invitation.accepted").details).toMatchObject({
      role: "child",
      method: "sso",
      providerId: provider.id,
    });
    expect(lastAuditEntry(family, "sso-link.added").details).toMatchObject({
      providerId: provider.id,
    });
  });

  it("lists the member who joined with SSO as active, not set-up pending", async () => {
    const admin = await makeAdmin();
    const provider = await addProvider(admin);
    const token = await invitationToken(admin);
    await roundTrip(provider.id, await started(await startJoin(token, provider.id)), {
      subject: "new-1",
    });

    const response = await send("GET", "/api/v1/members", undefined, { cookie: admin.cookie });

    expect(response.statusCode, response.body).toBe(200);
    const { members } = response.json<{ members: { username: string; state: string }[] }>();
    expect(members.find((member) => member.username === "newkid")?.state).toBe("active");
  });

  it("refuses an identity linked already, leaving the invitation usable", async () => {
    const admin = await makeAdmin();
    const provider = await addProvider(admin);
    await linkedChild(provider, { subject: "kid-1" });
    const token = await invitationToken(admin);

    const response = await roundTrip(
      provider.id,
      await started(await startJoin(token, provider.id)),
      {
        subject: "kid-1",
      },
    );

    expectRedirect(response, "/join?error=already-linked");
    expect(sqlCount("SELECT count(*) AS n FROM invitations WHERE used_at IS NULL")).toBe(1);
  });

  it("checks the invitation and the username before the browser leaves", async () => {
    const admin = await makeAdmin();
    const provider = await addProvider(admin);
    const token = await invitationToken(admin);

    expectProblem(await startJoin("not-a-token", provider.id), 400, problemTypes.invitationInvalid);
    expectProblem(await startJoin(token, provider.id, "ola"), 409, problemTypes.usernameTaken);
  });

  it("goes back with username-taken when the username was taken meanwhile", async () => {
    const admin = await makeAdmin();
    const provider = await addProvider(admin);
    const token = await invitationToken(admin);
    const start = await started(await startJoin(token, provider.id, "taken"));
    await family.makeSignedInMember({ role: "child", username: "taken" });

    const response = await roundTrip(provider.id, start, { subject: "new-1" });

    expectRedirect(response, "/join?error=username-taken");
    expect(sqlCount("SELECT count(*) AS n FROM sso_links")).toBe(0);
  });
});

describe("unlinking an SSO sign-in", () => {
  it("unlinks the member's own, ending no session", async () => {
    const provider = await addProvider(await makeAdmin());
    const child = await linkedChild(provider, { subject: "kid-1" });
    const [linked] = ownLinks(await ownMethods(child));

    const response = await send(
      "DELETE",
      `/api/v1/account/sso-links/${linked?.id ?? ""}`,
      undefined,
      {
        cookie: child.cookie,
      },
    );

    expect(response.statusCode, response.body).toBe(204);
    expect(ownLinks(await ownMethods(child))).toEqual([]);
    expect(await sessionOf(child.cookie)).toMatchObject({ signedIn: true });
    expect(lastAuditEntry(family, "sso-link.removed")).toMatchObject({
      actor: { kind: "member", memberId: child.member.id },
      targetMemberId: child.member.id,
      details: { linkId: linked?.id, providerId: provider.id, byManager: false },
    });
  });

  it("refuses the last way of signing in, and lets the password go while a link is left", async () => {
    const admin = await makeAdmin();
    const provider = await addProvider(admin);
    const child = await linkedChild(provider, { subject: "kid-1" });
    const [linked] = ownLinks(await ownMethods(child));

    const passwordRemoved = await send("DELETE", "/api/v1/account/password", undefined, {
      cookie: child.cookie,
    });
    const lastLink = await send(
      "DELETE",
      `/api/v1/account/sso-links/${linked?.id ?? ""}`,
      undefined,
      { cookie: child.cookie },
    );

    expect(passwordRemoved.statusCode, passwordRemoved.body).toBe(204);
    expectProblem(lastLink, 409, problemTypes.lastSignInMethod);
  });

  it("lets a Parent list and unlink a Child's, as a manager", async () => {
    const provider = await addProvider(await makeAdmin());
    const child = await linkedChild(provider, { subject: "kid-1" });
    const parent = await family.makeSignedInMember({ role: "parent" });

    const listed = await send("GET", `/api/v1/members/${child.member.id}/sso-links`, undefined, {
      cookie: parent.cookie,
    });
    const [linked] = listed.json<{ links: SsoLink[] }>().links;
    const response = await send(
      "DELETE",
      `/api/v1/members/${child.member.id}/sso-links/${linked?.id ?? ""}`,
      undefined,
      { cookie: parent.cookie },
    );

    expect(response.statusCode, response.body).toBe(204);
    expect(lastAuditEntry(family, "sso-link.removed")).toMatchObject({
      actor: { kind: "member", memberId: parent.member.id },
      targetMemberId: child.member.id,
      details: { byManager: true },
    });
  });

  it("refuses a Parent another Parent's, which an admin may unlink, never the last method", async () => {
    const admin = await makeAdmin();
    const provider = await addProvider(admin);
    const parent = await family.makeSignedInMember({ role: "parent" });
    await link(parent, provider.id, { subject: "parent-1" });
    const otherParent = await family.makeSignedInMember({ role: "parent" });
    const [linked] = ownLinks(await ownMethods(parent));
    const url = `/api/v1/members/${parent.member.id}/sso-links/${linked?.id ?? ""}`;

    const byParent = await send("DELETE", url, undefined, { cookie: otherParent.cookie });
    const listedByParent = await send(
      "GET",
      `/api/v1/members/${parent.member.id}/sso-links`,
      undefined,
      { cookie: otherParent.cookie },
    );
    const byAdmin = await send("DELETE", url, undefined, { cookie: admin.cookie });

    expectProblem(byParent, 403, problemTypes.forbidden);
    expectProblem(listedByParent, 403, problemTypes.forbidden);
    expect(byAdmin.statusCode, byAdmin.body).toBe(204);
  });

  it("refuses a manager the member's last way of signing in", async () => {
    const admin = await makeAdmin();
    const provider = await addProvider(admin);
    const child = await linkedChild(provider, { subject: "kid-1" });
    await send("DELETE", "/api/v1/account/password", undefined, { cookie: child.cookie });
    const [linked] = ownLinks(await ownMethods(child));

    const response = await send(
      "DELETE",
      `/api/v1/members/${child.member.id}/sso-links/${linked?.id ?? ""}`,
      undefined,
      { cookie: admin.cookie },
    );

    expectProblem(response, 409, problemTypes.lastSignInMethod);
  });
});

describe("the audit log of SSO", () => {
  it("holds no client secret, code, state, nonce, verifier, token or provider email", async () => {
    const admin = await makeAdmin();
    const provider = await addProvider(admin);
    const child = await linkedChild(provider, {
      subject: "kid-1",
      email: "kid-secret@example.org",
    });
    const flowTokens: string[] = [];
    const remember = (start: Started): Started => {
      flowTokens.push(start.cookie.split("=")[1] ?? "");
      return start;
    };
    expectRedirect(
      await roundTrip(provider.id, remember(await startSignIn(provider.id)), {
        subject: "kid-1",
        email: "kid-secret@example.org",
      }),
      "/",
    );
    await roundTrip(provider.id, remember(await startSignIn(provider.id)), {
      subject: "stranger",
      email: "stranger-secret@example.org",
    });
    const confirm = remember(
      await started(
        await send(
          "POST",
          "/api/v1/session/confirm/sso/start",
          { providerId: provider.id },
          {
            cookie: child.cookie,
          },
        ),
      ),
    );
    await roundTrip(provider.id, confirm, { subject: "kid-1", email: "kid-secret@example.org" });
    await changeProvider(admin, provider, { clientSecret: "another-client-secret" });

    const written = JSON.stringify(auditRows(family));
    const secrets = [
      CLIENT_SECRET,
      "another-client-secret",
      "kid-secret@example.org",
      "stranger-secret@example.org",
      ...fake.secrets,
      ...flowTokens,
      ...family.database.sqlite
        .prepare<[], { state: string; nonce: string | null }>("SELECT state, nonce FROM sso_flows")
        .all()
        .flatMap((flow) => [flow.state, flow.nonce ?? "no nonce"]),
    ];
    expect(fake.secrets.size).toBeGreaterThan(8);
    for (const secret of secrets) expect(written).not.toContain(secret);
    expect(written).toContain("sso-link.added");
    expect(written).toContain("sign-in.failed");
  });
});

describe("in production", () => {
  it("refuses a loopback http:// issuer", async () => {
    await family.close();
    family = await makeFamily({
      ssoProtocol: fake,
      config: loadConfig({ NODE_ENV: "production", PUBLIC_ORIGIN: "http://localhost:8470" }),
    });
    const admin = await makeAdmin();
    const { newProviderId } = (
      await send("GET", "/api/v1/settings/sso-providers", undefined, { cookie: admin.cookie })
    ).json<SsoProvidersSettings>();

    const response = await send(
      "POST",
      "/api/v1/settings/sso-providers",
      {
        id: newProviderId,
        kind: "oidc",
        name: "Local",
        issuer: "http://127.0.0.1:9400",
        clientId: "x",
        clientSecret: "y",
        enabled: true,
      },
      { cookie: admin.cookie },
    );

    expectProblem(response, 422, problemTypes.validationFailed);
    expect(fake.discovered).toEqual([]);
  });
});
