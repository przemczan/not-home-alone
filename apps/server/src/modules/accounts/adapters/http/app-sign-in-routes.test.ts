import {
  appSignInRedirectUris,
  problemMediaType,
  problemTypes,
  type AccountSession,
  type AppSession,
  type ProblemType,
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
  MEMBER_PASSWORD,
  sessionCookieHeader,
  sha256,
  type Family,
  type FamilyOptions,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { SESSION_COOKIE } from "../../../../platform/http/session-cookie.ts";
import { DEFAULT_SECURITY_SETTINGS } from "../../../../platform/security/security-settings.ts";
import { fakeAssertion, fakeRegistration } from "../../../../test-support/fake-passkey-verifier.ts";
import { apiHeaders, TEST_APP_REDIRECT_URI } from "../../../../test-support/test-app.ts";

// RFC 7636 Appendix B.
const CODE_VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CODE_CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const STATE = "app-state-1";

let family: Family;

async function useFamily(options: FamilyOptions = {}): Promise<void> {
  await family.close();
  family = await makeFamily(options);
}

beforeEach(async () => {
  family = await makeFamily();
});
afterEach(async () => {
  await family.close();
});

interface Request {
  readonly cookie?: string;
  readonly bearer?: string;
  readonly authorization?: string;
  readonly payload?: object;
  /** Whether it comes from the instance's own pages, as the web app's calls do; true by default. */
  readonly fromPages?: boolean;
  readonly remoteAddress?: string;
}

function request(
  method: "GET" | "POST" | "PUT" | "DELETE",
  url: string,
  options: Request = {},
): Promise<LightMyRequestResponse> {
  const authorization =
    options.authorization ??
    (options.bearer === undefined ? undefined : `Bearer ${options.bearer}`);
  return family.app.inject({
    method,
    url,
    headers: {
      ...(options.fromPages === false ? {} : apiHeaders),
      "user-agent": TEST_USER_AGENT,
      ...(options.cookie === undefined ? {} : { cookie: options.cookie }),
      ...(authorization === undefined ? {} : { authorization }),
    },
    remoteAddress: options.remoteAddress ?? family.nextAddress(),
    ...(options.payload === undefined ? {} : { payload: options.payload }),
  });
}

function expectProblem(response: LightMyRequestResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json()).toMatchObject({ type, status });
}

function issueCode(
  member: SignedInTestMember,
  overrides: Partial<Record<"redirectUri" | "codeChallenge" | "state", string>> = {},
): Promise<LightMyRequestResponse> {
  return request("POST", "/api/v1/app-sign-in/codes", {
    cookie: member.cookie,
    payload: {
      redirectUri: TEST_APP_REDIRECT_URI,
      codeChallenge: CODE_CHALLENGE,
      codeChallengeMethod: "S256",
      state: STATE,
      ...overrides,
    },
  });
}

/** Issues a code as the member confirmed it, and answers the code the app link carries. */
async function issuedCode(member: SignedInTestMember): Promise<string> {
  const response = await issueCode(member);
  expect(response.statusCode, response.body).toBe(200);
  const link = new URL(response.json<{ redirectTo: string }>().redirectTo);
  return link.searchParams.get("code") ?? "";
}

/** The app's swap, as the app makes it: no cookie, no Origin, no `x-nha-request`. */
function exchange(
  code: string,
  overrides: Partial<Record<"codeVerifier" | "redirectUri", string>> = {},
  remoteAddress?: string,
): Promise<LightMyRequestResponse> {
  return request("POST", "/api/v1/app-sign-in/token", {
    fromPages: false,
    payload: {
      code,
      codeVerifier: CODE_VERIFIER,
      redirectUri: TEST_APP_REDIRECT_URI,
      ...overrides,
    },
    ...(remoteAddress === undefined ? {} : { remoteAddress }),
  });
}

/** Signs the member's app in, and answers its bearer token. */
async function signedInApp(
  member: SignedInTestMember,
): Promise<{ token: string; sessionId: string }> {
  const response = await exchange(await issuedCode(member));
  expect(response.statusCode, response.body).toBe(200);
  const { token } = response.json<AppSession>();
  return { token, sessionId: sessionIdOf(token) };
}

function sessionIdOf(token: string): string {
  const row = family.database.sqlite
    .prepare<[], { id: string; token_hash: Buffer }>("SELECT id, token_hash FROM sessions")
    .all()
    .find((session) => session.token_hash.equals(sha256(token)));
  if (row === undefined) throw new Error("No session has this token");
  return row.id;
}

function sessionsOf(options: Request): Promise<LightMyRequestResponse> {
  return request("GET", "/api/v1/account/sessions", options);
}

function codeCount(): number {
  return (
    family.database.sqlite
      .prepare<[], { count: number }>("SELECT count(*) AS count FROM app_sign_in_codes")
      .get()?.count ?? 0
  );
}

describe("issuing an app sign-in code", () => {
  it("sends the browser to the app link with a code and the app's state, keeping only the code's hash", async () => {
    const mum = await family.makeSignedInMember({ role: "parent", username: "mum" });

    const response = await issueCode(mum);

    expect(response.statusCode, response.body).toBe(200);
    const link = new URL(response.json<{ redirectTo: string }>().redirectTo);
    expect(`${link.origin}${link.pathname}`).toBe(TEST_APP_REDIRECT_URI);
    expect(link.searchParams.get("state")).toBe(STATE);
    const code = link.searchParams.get("code") ?? "";
    expect(code.length).toBeGreaterThanOrEqual(32);
    const row = family.database.sqlite
      .prepare<[], Record<string, unknown>>("SELECT * FROM app_sign_in_codes")
      .get();
    expect(row).toMatchObject({
      member_id: mum.member.id,
      code_hash: sha256(code),
      code_challenge: CODE_CHALLENGE,
      redirect_uri: TEST_APP_REDIRECT_URI,
      expires_at: family.clock.now().getTime() + 60_000,
      used_at: null,
      session_id: null,
      user_agent: TEST_USER_AGENT,
    });
    expect(JSON.stringify(row)).not.toContain(code);
    expect(lastAuditEntry(family, "app-sign-in.code-issued")).toMatchObject({
      details: { redirectUri: TEST_APP_REDIRECT_URI },
      targetMemberId: mum.member.id,
      outcome: "succeeded",
    });
    expect(JSON.stringify(auditEntries(family))).not.toContain(code);
  });

  it("refuses a link the server doesn't send codes to, issuing nothing", async () => {
    const mum = await family.makeSignedInMember({ role: "parent" });

    for (const redirectUri of [
      "https://evil.example.test/sign-in",
      `${TEST_APP_REDIRECT_URI}/more`,
      `${TEST_APP_REDIRECT_URI}?next=1`,
    ]) {
      expectProblem(
        await issueCode(mum, { redirectUri }),
        400,
        problemTypes.appSignInRedirectInvalid,
      );
    }
    expect(codeCount()).toBe(0);
    expect(auditEntries(family, "app-sign-in.code-issued")).toEqual([]);
  });

  it("issues codes with the server's own list only to the link on the app's own scheme", async () => {
    const appLink = "com.notnullsoft.nothomealone:/app-sign-in";
    expect(appSignInRedirectUris).toEqual([appLink]);
    await useFamily({ allowedAppRedirectUris: appSignInRedirectUris });
    const mum = await family.makeSignedInMember({ role: "parent" });

    const response = await issueCode(mum, { redirectUri: appLink });
    expect(response.statusCode, response.body).toBe(200);
    const link = new URL(response.json<{ redirectTo: string }>().redirectTo);
    expect(`${link.protocol}${link.pathname}`).toBe(appLink);
    expect(link.searchParams.get("state")).toBe(STATE);
    const swapped = await exchange(link.searchParams.get("code") ?? "", { redirectUri: appLink });
    expect(swapped.statusCode, swapped.body).toBe(200);

    for (const redirectUri of [
      TEST_APP_REDIRECT_URI,
      "com.notnullsoft.nothomealone:/other",
      "com.example.other:/app-sign-in",
      "https://notnullsoft.pl/nothomealone/app-sign-in",
    ]) {
      expectProblem(
        await issueCode(mum, { redirectUri }),
        400,
        problemTypes.appSignInRedirectInvalid,
      );
    }
    expect(codeCount()).toBe(1);
  });

  it("needs a signed-in member and the instance's own pages", async () => {
    const mum = await family.makeSignedInMember({ role: "parent" });
    const body = {
      redirectUri: TEST_APP_REDIRECT_URI,
      codeChallenge: CODE_CHALLENGE,
      codeChallengeMethod: "S256",
      state: STATE,
    };

    expectProblem(
      await request("POST", "/api/v1/app-sign-in/codes", { payload: body }),
      401,
      problemTypes.signInRequired,
    );
    expectProblem(
      await request("POST", "/api/v1/app-sign-in/codes", {
        cookie: mum.cookie,
        payload: body,
        fromPages: false,
      }),
      403,
      problemTypes.forbidden,
    );
    expect(codeCount()).toBe(0);
  });

  it("takes only an S256 challenge", async () => {
    const mum = await family.makeSignedInMember({ role: "parent" });

    const response = await request("POST", "/api/v1/app-sign-in/codes", {
      cookie: mum.cookie,
      payload: {
        redirectUri: TEST_APP_REDIRECT_URI,
        codeChallenge: CODE_VERIFIER,
        codeChallengeMethod: "plain",
        state: STATE,
      },
    });

    expectProblem(response, 400, problemTypes.validationFailed);
  });
});

describe("swapping an app sign-in code", () => {
  it("answers a bearer token on a new own-device app session, setting no cookie", async () => {
    const mum = await family.makeSignedInMember({ role: "parent", username: "mum" });
    const code = await issuedCode(mum);

    const response = await exchange(code);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers["set-cookie"]).toBeUndefined();
    const { token, session } = response.json<AppSession>();
    expect(session).toMatchObject({ member: { id: mum.member.id }, sharedDevice: false });
    const sessionId = sessionIdOf(token);
    expect(
      family.database.sqlite
        .prepare<[string], Record<string, unknown>>(
          "SELECT client, shared_device FROM sessions WHERE id = ?",
        )
        .get(sessionId),
    ).toEqual({ client: "app", shared_device: 0 });
    expect(
      JSON.stringify(family.database.sqlite.prepare("SELECT * FROM sessions").all()),
    ).not.toContain(token);
    expect(lastAuditEntry(family, "sign-in.succeeded")).toMatchObject({
      details: { method: "app-code", sessionId, sharedDevice: false },
      targetMemberId: mum.member.id,
      outcome: "succeeded",
    });
    expect(JSON.stringify(auditEntries(family))).not.toContain(token);
    expect(JSON.stringify(auditEntries(family))).not.toContain(CODE_VERIFIER);

    const listed = await sessionsOf({ cookie: mum.cookie });
    expect(listed.json<{ sessions: AccountSession[] }>().sessions).toContainEqual(
      expect.objectContaining({
        id: sessionId,
        client: "app",
        current: false,
        sharedDevice: false,
      }),
    );
    const fromApp = await sessionsOf({ bearer: token, fromPages: false });
    expect(fromApp.statusCode, fromApp.body).toBe(200);
    expect(fromApp.json<{ sessions: AccountSession[] }>().sessions).toContainEqual(
      expect.objectContaining({ id: sessionId, client: "app", current: true }),
    );
  });

  it("answers every failure with the same problem and records it", async () => {
    const mum = await family.makeSignedInMember({ role: "parent" });
    const code = await issuedCode(mum);

    const failures = [
      await exchange(code, { codeVerifier: `${CODE_VERIFIER.slice(0, -1)}x` }),
      await exchange(code, { redirectUri: "https://evil.example.test/sign-in" }),
      await exchange("not-a-code-anyone-was-given"),
    ];

    for (const failure of failures) {
      expectProblem(failure, 400, problemTypes.appSignInCodeInvalid);
      expect(failure.json()).toEqual(failures[0]?.json());
    }
    expect(auditEntries(family, "sign-in.failed")).toEqual([
      expect.objectContaining({ details: { method: "app-code" }, targetMemberId: mum.member.id }),
      expect.objectContaining({ details: { method: "app-code" }, targetMemberId: mum.member.id }),
      expect.objectContaining({ details: { method: "app-code" }, targetMemberId: null }),
    ]);
    expect(
      family.database.sqlite
        .prepare("SELECT count(*) AS count FROM sessions WHERE client = 'app'")
        .get(),
    ).toEqual({ count: 0 });
  });

  it("refuses a code after 60 seconds", async () => {
    const mum = await family.makeSignedInMember({ role: "parent" });
    const code = await issuedCode(mum);

    family.clock.advance({ ms: 60_000 });

    expectProblem(await exchange(code), 400, problemTypes.appSignInCodeInvalid);
  });

  it("ends the session a reused code started, and records the reuse", async () => {
    const mum = await family.makeSignedInMember({ role: "parent" });
    const code = await issuedCode(mum);
    const first = await exchange(code);
    const { token } = first.json<AppSession>();
    const sessionId = sessionIdOf(token);
    const ended: string[] = [];
    family.sessionEnded.onSessionEnded((id) => ended.push(id));

    expectProblem(await exchange(code), 400, problemTypes.appSignInCodeInvalid);

    expect(ended).toEqual([sessionId]);
    expectProblem(
      await sessionsOf({ bearer: token, fromPages: false }),
      401,
      problemTypes.signInRequired,
    );
    expect(lastAuditEntry(family, "app-sign-in.code-reused")).toMatchObject({
      details: { sessionId },
      targetMemberId: mum.member.id,
      outcome: "refused",
    });
    expect(lastAuditEntry(family, "sign-in.failed").details).toEqual({ method: "app-code" });
  });

  it("counts failures against the address's limit on failed sign-ins", async () => {
    const remoteAddress = family.nextAddress();
    const limit = DEFAULT_SECURITY_SETTINGS.signInFailuresPerMinute;
    for (let failures = 0; failures < limit; failures += 1) {
      expectProblem(
        await exchange(`unknown-${failures}`, {}, remoteAddress),
        400,
        problemTypes.appSignInCodeInvalid,
      );
    }
    const mum = await family.makeSignedInMember({ role: "parent" });
    const code = await issuedCode(mum);

    expectProblem(await exchange(code, {}, remoteAddress), 429, problemTypes.rateLimited);
    expect(lastAuditEntry(family, "sign-in.rate-limited").details).toMatchObject({
      limit: "address",
    });
    expect((await exchange(code)).statusCode).toBe(200);
  });
});

describe("a bearer token", () => {
  it("signs requests in with no Origin or x-nha-request, while a cookie still needs them", async () => {
    const mum = await family.makeSignedInMember({ role: "parent" });
    const { token } = await signedInApp(mum);

    const confirmed = await request("POST", "/api/v1/session/confirm", {
      bearer: token,
      fromPages: false,
      payload: { password: MEMBER_PASSWORD },
    });
    expect(confirmed.statusCode, confirmed.body).toBe(200);

    expectProblem(
      await request("POST", "/api/v1/session/confirm", {
        cookie: mum.cookie,
        fromPages: false,
        payload: { password: MEMBER_PASSWORD },
      }),
      403,
      problemTypes.forbidden,
    );
  });

  it("works only as a header for an app session, and a cookie only for a browser's", async () => {
    const mum = await family.makeSignedInMember({ role: "parent" });
    const { token } = await signedInApp(mum);

    expectProblem(
      await sessionsOf({ bearer: mum.token, fromPages: false }),
      401,
      problemTypes.signInRequired,
    );
    expectProblem(
      await sessionsOf({ cookie: sessionCookieHeader(token) }),
      401,
      problemTypes.signInRequired,
    );
  });

  it("is read from the Authorization header alone: a bad one isn't helped by a cookie, and a query string is ignored", async () => {
    const mum = await family.makeSignedInMember({ role: "parent" });
    const { token } = await signedInApp(mum);

    for (const authorization of ["Bearer", `Bearer ${token} extra`]) {
      expectProblem(
        await sessionsOf({ authorization, cookie: mum.cookie }),
        401,
        problemTypes.signInRequired,
      );
    }
    expectProblem(
      await request("GET", `/api/v1/account/sessions?access_token=${token}`, { fromPages: false }),
      401,
      problemTypes.signInRequired,
    );
    expect((await sessionsOf({ authorization: `bearer ${token}` })).statusCode).toBe(200);
  });

  it("is only the Bearer scheme: a browser sending a proxy's credentials stays a cookie request, origin checks and all", async () => {
    const mum = await family.makeSignedInMember({ role: "parent" });
    const { token } = await signedInApp(mum);
    const basic = `Basic ${Buffer.from("proxy:secret").toString("base64")}`;

    expect((await sessionsOf({ authorization: basic, cookie: mum.cookie })).statusCode).toBe(200);
    expectProblem(
      await sessionsOf({ authorization: `Basic ${token}`, fromPages: false }),
      401,
      problemTypes.signInRequired,
    );
    expectProblem(
      await request("POST", "/api/v1/session/confirm", {
        authorization: basic,
        cookie: mum.cookie,
        fromPages: false,
        payload: { password: MEMBER_PASSWORD },
      }),
      403,
      problemTypes.forbidden,
    );
  });

  it("answers 401 once the member ends its session from their device list", async () => {
    const mum = await family.makeSignedInMember({ role: "parent" });
    const { token, sessionId } = await signedInApp(mum);

    const ended = await request("DELETE", `/api/v1/account/sessions/${sessionId}`, {
      cookie: mum.cookie,
    });
    expect(ended.statusCode, ended.body).toBe(204);

    expectProblem(
      await sessionsOf({ bearer: token, fromPages: false }),
      401,
      problemTypes.signInRequired,
    );
  });

  it("signs the app out with no cookie to clear", async () => {
    const mum = await family.makeSignedInMember({ role: "parent" });
    const { token } = await signedInApp(mum);

    const signedOut = await request("DELETE", "/api/v1/session", {
      bearer: token,
      fromPages: false,
    });

    expect(signedOut.statusCode, signedOut.body).toBe(200);
    expect(signedOut.cookies.find((cookie) => cookie.name === SESSION_COOKIE)).toBeUndefined();
    expectProblem(
      await sessionsOf({ bearer: token, fromPages: false }),
      401,
      problemTypes.signInRequired,
    );
  });
});

describe("renewing an app session", () => {
  it("keeps its token after a password confirm and a password change made with it", async () => {
    const mum = await family.makeSignedInMember({ role: "parent" });
    const { token } = await signedInApp(mum);
    family.clock.advance({ minutes: 11 });

    const confirmed = await request("POST", "/api/v1/session/confirm", {
      bearer: token,
      payload: { password: MEMBER_PASSWORD },
    });
    expect(confirmed.statusCode, confirmed.body).toBe(200);
    expect(confirmed.headers["set-cookie"]).toBeUndefined();

    const changed = await request("PUT", "/api/v1/account/password", {
      bearer: token,
      payload: { password: "a whole new password for mum" },
    });
    expect(changed.statusCode, changed.body).toBe(204);
    expect(changed.headers["set-cookie"]).toBeUndefined();

    expect((await sessionsOf({ bearer: token })).statusCode).toBe(200);
  });

  it("keeps its token after a passkey confirm made with it", async () => {
    const mum = await family.makeSignedInMember({ role: "parent" });
    const added = await passkeyAdded(mum, "cred-mum");
    expect(added.statusCode, added.body).toBe(201);
    const { token } = await signedInApp(mum);
    family.clock.advance({ minutes: 11 });

    // As the app asks: a bearer token, no cookie, no Origin, no `x-nha-request`.
    const started = await request("POST", "/api/v1/session/confirm/passkey/options", {
      bearer: token,
      fromPages: false,
    });
    expect(started.statusCode, started.body).toBe(200);
    expect(started.headers["set-cookie"]).toBeUndefined();
    const { challenge } = started.json<{ options: { challenge: string } }>().options;
    const confirmed = await request("POST", "/api/v1/session/confirm/passkey", {
      bearer: token,
      fromPages: false,
      payload: { response: fakeAssertion("cred-mum", challenge, 1) },
    });

    expect(confirmed.statusCode, confirmed.body).toBe(200);
    expect(confirmed.headers["set-cookie"]).toBeUndefined();
    expect((await sessionsOf({ bearer: token })).statusCode).toBe(200);
  });

  it("confirms only with the challenge it was given for its own session", async () => {
    const mum = await family.makeSignedInMember({ role: "parent" });
    expect((await passkeyAdded(mum, "cred-mum")).statusCode).toBe(201);
    const { token } = await signedInApp(mum);
    const { token: otherToken } = await signedInApp(mum);
    family.clock.advance({ minutes: 11 });

    const started = await request("POST", "/api/v1/session/confirm/passkey/options", {
      bearer: otherToken,
      fromPages: false,
    });
    const { challenge } = started.json<{ options: { challenge: string } }>().options;
    const confirmed = await request("POST", "/api/v1/session/confirm/passkey", {
      bearer: token,
      fromPages: false,
      payload: { response: fakeAssertion("cred-mum", challenge, 1) },
    });

    expectProblem(confirmed, 401, problemTypes.signInFailed);
  });
});

describe("adding a passkey from the app", () => {
  it("registers it with a bearer token and no cookie, keeping the token", async () => {
    const mum = await family.makeSignedInMember({ role: "parent" });
    const { token } = await signedInApp(mum);

    const started = await request("POST", "/api/v1/account/passkeys/options", {
      bearer: token,
      fromPages: false,
    });
    expect(started.statusCode, started.body).toBe(200);
    expect(started.headers["set-cookie"]).toBeUndefined();
    const { challenge } = started.json<{ options: { challenge: string } }>().options;
    const added = await request("POST", "/api/v1/account/passkeys", {
      bearer: token,
      fromPages: false,
      payload: { response: fakeRegistration("cred-phone", challenge), name: "Phone" },
    });

    expect(added.statusCode, added.body).toBe(201);
    expect(added.headers["set-cookie"]).toBeUndefined();
    expect((await sessionsOf({ bearer: token })).statusCode).toBe(200);
    const listed = await request("GET", "/api/v1/account/sign-in-methods", { bearer: token });
    expect(JSON.stringify(listed.json())).toContain("Phone");
  });

  it("refuses a challenge given to another member", async () => {
    const mum = await family.makeSignedInMember({ role: "parent", username: "mum" });
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    const { token } = await signedInApp(mum);
    const { token: dadsToken } = await signedInApp(dad);

    const started = await request("POST", "/api/v1/account/passkeys/options", {
      bearer: dadsToken,
      fromPages: false,
    });
    const { challenge } = started.json<{ options: { challenge: string } }>().options;
    const added = await request("POST", "/api/v1/account/passkeys", {
      bearer: token,
      fromPages: false,
      payload: { response: fakeRegistration("cred-phone", challenge), name: "Phone" },
    });

    expectProblem(added, 422, problemTypes.passkeyFailed);
  });
});

/** The app's request for passkey sign-in options, as the app makes it: answers their challenge. */
async function appPasskeyChallenge(): Promise<string> {
  const started = await request("POST", "/api/v1/app-sign-in/passkey/options", {
    fromPages: false,
  });
  expect(started.statusCode, started.body).toBe(200);
  expect(started.headers["set-cookie"]).toBeUndefined();
  return started.json<{ options: { challenge: string } }>().options.challenge;
}

/** The app's passkey sign-in, as the app makes it. */
function signInAppWithPasskey(
  credentialId: string,
  challenge: string,
  signCount: number,
): Promise<LightMyRequestResponse> {
  return request("POST", "/api/v1/app-sign-in/passkey", {
    fromPages: false,
    payload: { response: fakeAssertion(credentialId, challenge, signCount) },
  });
}

describe("signing the app in with a passkey", () => {
  it("answers a bearer token on a new own-device app session, setting no cookie", async () => {
    const mum = await family.makeSignedInMember({ role: "parent" });
    expect((await passkeyAdded(mum, "cred-mum")).statusCode).toBe(201);

    const response = await signInAppWithPasskey("cred-mum", await appPasskeyChallenge(), 1);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers["set-cookie"]).toBeUndefined();
    const { token, session } = response.json<AppSession>();
    expect(session).toMatchObject({ member: { id: mum.member.id }, sharedDevice: false });
    expect(
      family.database.sqlite
        .prepare<[string], Record<string, unknown>>(
          "SELECT client, shared_device FROM sessions WHERE id = ?",
        )
        .get(sessionIdOf(token)),
    ).toEqual({ client: "app", shared_device: 0 });
    expect(lastAuditEntry(family, "sign-in.succeeded")).toMatchObject({
      targetMemberId: mum.member.id,
      outcome: "succeeded",
    });
    expect(JSON.stringify(auditEntries(family))).not.toContain(token);
    expect((await sessionsOf({ bearer: token, fromPages: false })).statusCode).toBe(200);
  });

  it("refuses a used or unknown challenge with sign-in-failed", async () => {
    const mum = await family.makeSignedInMember({ role: "parent" });
    expect((await passkeyAdded(mum, "cred-mum")).statusCode).toBe(201);
    const challenge = await appPasskeyChallenge();
    expect((await signInAppWithPasskey("cred-mum", challenge, 1)).statusCode).toBe(200);

    expectProblem(
      await signInAppWithPasskey("cred-mum", challenge, 2),
      401,
      problemTypes.signInFailed,
    );
    expectProblem(
      await signInAppWithPasskey("cred-mum", Buffer.from("never-given").toString("base64url"), 3),
      401,
      problemTypes.signInFailed,
    );
  });

  it("refuses a disabled member", async () => {
    const mum = await family.makeSignedInMember({ role: "parent" });
    expect((await passkeyAdded(mum, "cred-mum")).statusCode).toBe(201);
    family.database.sqlite
      .prepare("UPDATE members SET disabled_at = ? WHERE id = ?")
      .run(family.clock.now().getTime(), mum.member.id);

    expectProblem(
      await signInAppWithPasskey("cred-mum", await appPasskeyChallenge(), 1),
      401,
      problemTypes.signInFailed,
    );
  });

  it("is refused at the browser's passkey sign-in, which names its challenge by cookie alone", async () => {
    const mum = await family.makeSignedInMember({ role: "parent" });
    expect((await passkeyAdded(mum, "cred-mum")).statusCode).toBe(201);
    const { token } = await signedInApp(mum);

    const response = await request("POST", "/api/v1/session/passkey", {
      bearer: token,
      fromPages: false,
      payload: { response: fakeAssertion("cred-mum", await appPasskeyChallenge(), 1) },
    });

    expectProblem(response, 401, problemTypes.signInFailed);
    expect((await sessionsOf({ bearer: token, fromPages: false })).statusCode).toBe(200);
  });
});

async function passkeyAdded(
  member: SignedInTestMember,
  credentialId: string,
): Promise<LightMyRequestResponse> {
  const started = await request("POST", "/api/v1/account/passkeys/options", {
    cookie: member.cookie,
  });
  const webauthnCookie = started.cookies
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join("; ");
  const { challenge } = started.json<{ options: { challenge: string } }>().options;
  return request("POST", "/api/v1/account/passkeys", {
    cookie: `${member.cookie}; ${webauthnCookie}`,
    payload: { response: fakeRegistration(credentialId, challenge), name: "Phone" },
  });
}
