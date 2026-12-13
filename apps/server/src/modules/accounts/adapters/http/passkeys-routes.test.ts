import {
  problemMediaType,
  problemTypes,
  type AddedSecondFactor,
  type PasskeyCreationOptions,
  type PasskeyRequestOptions,
  type ProblemType,
  type SignedInSession,
  type SignInMethods,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditEntries, auditRows, lastAuditEntry } from "../../../../../test/support/audit.ts";
import {
  challengeCookieHeader,
  challengeTokenOf,
  makeFamily,
  MEMBER_PASSWORD,
  sessionCookieHeader,
  sessionTokenOf,
  setupTokenOf,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { SESSION_COOKIE, WEBAUTHN_COOKIE } from "../../../../platform/http/session-cookie.ts";
import { DEFAULT_SECURITY_SETTINGS } from "../../../../platform/security/security-settings.ts";
import { fakeAssertion, fakeRegistration } from "../../../../test-support/fake-passkey-verifier.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";

const MINUTE_MS = 60 * 1000;

let family: Family;

beforeEach(async () => {
  family = await makeFamily();
});
afterEach(async () => {
  await family.close();
});

function send(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  url: string,
  payload?: object,
  cookies: readonly (string | undefined)[] = [],
): Promise<LightMyRequestResponse> {
  const cookie = cookies.filter((each) => each !== undefined).join("; ");
  return family.app.inject({
    method,
    url,
    headers: { ...apiHeaders, ...(cookie === "" ? {} : { cookie }) },
    remoteAddress: family.nextAddress(),
    ...(payload === undefined ? {} : { payload }),
  });
}

function expectProblem(response: LightMyRequestResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json()).toMatchObject({ type, status });
}

function expectPasskeyFailed(response: LightMyRequestResponse, reason: string): void {
  expectProblem(response, 422, problemTypes.passkeyFailed);
  expect(response.json()).toMatchObject({ reasons: [reason] });
}

/** The `cookie` header part naming the ceremony's challenge the options set. */
function webauthnCookieOf(response: LightMyRequestResponse): string {
  const cookie = response.cookies.find((each) => each.name === WEBAUTHN_COOKIE);
  if (cookie === undefined) throw new Error(`No WebAuthn cookie: ${response.body}`);
  return `${WEBAUTHN_COOKIE}=${cookie.value}`;
}

/** Either ceremony's options, as a test reads them. */
type CeremonyOptions = PasskeyCreationOptions & PasskeyRequestOptions;

/** Options a ceremony's start answered, with the cookie its finish sends back. */
async function options(
  url: string,
  payload: object | undefined,
  cookies: readonly (string | undefined)[] = [],
): Promise<{ options: CeremonyOptions; cookie: string }> {
  const response = await send("POST", url, payload, cookies);
  expect(response.statusCode, response.body).toBe(200);
  return {
    options: response.json<{ options: CeremonyOptions }>().options,
    cookie: webauthnCookieOf(response),
  };
}

async function addPasskey(
  member: SignedInTestMember,
  credentialId: string,
  name = "Laptop",
): Promise<LightMyRequestResponse> {
  const started = await options("/api/v1/account/passkeys/options", undefined, [member.cookie]);
  return send(
    "POST",
    "/api/v1/account/passkeys",
    { response: fakeRegistration(credentialId, started.options.challenge), name },
    [member.cookie, started.cookie],
  );
}

/** Adds a passkey and answers its id, as a second factor's. */
async function addedPasskey(member: SignedInTestMember, credentialId: string): Promise<string> {
  const response = await addPasskey(member, credentialId);
  expect(response.statusCode, response.body).toBe(201);
  return response.json<AddedSecondFactor>().secondFactor.id;
}

async function signInWithPasskey(
  credentialId: string,
  signCount: number,
  sharedDevice?: boolean,
): Promise<LightMyRequestResponse> {
  const started = await options("/api/v1/session/passkey/options", undefined);
  return send(
    "POST",
    "/api/v1/session/passkey",
    {
      response: fakeAssertion(credentialId, started.options.challenge, signCount),
      ...(sharedDevice === undefined ? {} : { sharedDevice }),
    },
    [started.cookie],
  );
}

function signInWithPassword(username: string): Promise<LightMyRequestResponse> {
  return send("POST", "/api/v1/session", { username, password: MEMBER_PASSWORD });
}

async function methodsOf(member: SignedInTestMember): Promise<SignInMethods> {
  const response = await send("GET", "/api/v1/account/sign-in-methods", undefined, [member.cookie]);
  expect(response.statusCode, response.body).toBe(200);
  return response.json<SignInMethods>();
}

async function sessionOf(cookie: string): Promise<SignedInSession> {
  const response = await send("GET", "/api/v1/session", undefined, [cookie]);
  expect(response.statusCode, response.body).toBe(200);
  return response.json<SignedInSession>();
}

function countOf(table: string, memberId: string): number {
  return (
    family.database.sqlite
      .prepare<[string], { n: number }>(`SELECT count(*) AS n FROM ${table} WHERE member_id = ?`)
      .get(memberId)?.n ?? 0
  );
}

function passwordHashOf(memberId: string): string | null {
  return (
    family.database.sqlite
      .prepare<[string], { password_hash: string | null }>(
        "SELECT password_hash FROM members WHERE id = ?",
      )
      .get(memberId)?.password_hash ?? null
  );
}

/** Makes the member's sign-in older than 10 minutes, so it no longer counts as recent. */
function staleSignIn(): void {
  family.clock.advance({ minutes: 11 });
}

describe("the caller's own passkeys", () => {
  it("adds, renames and removes a passkey, setting the WebAuthn cookie for the ceremony", async () => {
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });

    const started = await send("POST", "/api/v1/account/passkeys/options", undefined, [dad.cookie]);
    expect(started.statusCode, started.body).toBe(200);
    expect(started.cookies.find((each) => each.name === WEBAUTHN_COOKIE)).toMatchObject({
      secure: true,
      httpOnly: true,
      sameSite: "Strict",
      path: "/",
      maxAge: 5 * 60,
    });
    const { challenge, user } = started.json<{ options: PasskeyCreationOptions }>().options;
    expect(user).toMatchObject({ name: "dad" });
    expect(user.id).not.toBe(Buffer.from(dad.member.id).toString("base64url"));

    const added = await send(
      "POST",
      "/api/v1/account/passkeys",
      { response: fakeRegistration("cred-dad-1", challenge), name: " Laptop " },
      [dad.cookie, webauthnCookieOf(started)],
    );
    expect(added.statusCode, added.body).toBe(201);
    // A Parent's passkey is a sign-in method only: it brings no recovery codes.
    expect(added.json()).toMatchObject({
      secondFactor: { kind: "passkey", name: "Laptop" },
      recoveryCodes: null,
    });
    expect(added.cookies.find((each) => each.name === WEBAUTHN_COOKIE)?.value).toBe("");
    const { id } = added.json<AddedSecondFactor>().secondFactor;
    expect(lastAuditEntry(family, "second-factor.added")).toMatchObject({
      details: { secondFactorId: id, kind: "passkey" },
      targetMemberId: dad.member.id,
    });

    const renamed = await send("PATCH", `/api/v1/account/second-factors/${id}`, { name: "Phone" }, [
      dad.cookie,
    ]);
    expect(renamed.statusCode, renamed.body).toBe(200);
    expect(renamed.json()).toMatchObject({ id, kind: "passkey", name: "Phone" });
    expect(lastAuditEntry(family, "passkey.renamed")).toMatchObject({
      details: { secondFactorId: id },
    });
    expect(await methodsOf(dad)).toMatchObject({
      methods: [{ kind: "password" }, { kind: "passkey", passkey: { id, name: "Phone" } }],
      secondFactors: [],
      recoveryCodesLeft: 0,
      secondStepRequired: false,
    });

    const removed = await send("DELETE", `/api/v1/account/second-factors/${id}`, undefined, [
      dad.cookie,
    ]);
    expect(removed.statusCode, removed.body).toBe(204);
    expect(lastAuditEntry(family, "second-factor.removed")).toMatchObject({
      details: { secondFactorId: id, kind: "passkey" },
    });
  });

  it("renames only the caller's own passkeys", async () => {
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    const mum = await family.makeSignedInMember({ role: "parent", username: "mum" });
    const dadsPasskey = await addedPasskey(dad, "cred-dad");
    await family.enrolTotp(mum);
    const appId = (await methodsOf(mum)).secondFactors[0]?.id;
    if (appId === undefined) throw new Error("Mum has no app");

    for (const id of [dadsPasskey, appId, "00000000-0000-4000-8000-000000000000"]) {
      expectProblem(
        await send("PATCH", `/api/v1/account/second-factors/${id}`, { name: "Mine" }, [mum.cookie]),
        404,
        problemTypes.notFound,
      );
    }
  });

  it("needs a recent sign-in", async () => {
    const dad = await family.makeSignedInMember({ role: "parent", recent: false });
    expectProblem(
      await send("POST", "/api/v1/account/passkeys/options", undefined, [dad.cookie]),
      403,
      problemTypes.recentSignInRequired,
    );
  });

  it("refuses a passkey added already, another ceremony's challenge and the 21st", async () => {
    const dad = await family.makeSignedInMember({ role: "parent" });
    await addedPasskey(dad, "cred-0");
    expectPasskeyFailed(await addPasskey(dad, "cred-0"), "already-added");

    const started = await options("/api/v1/account/passkeys/options", undefined, [dad.cookie]);
    expectPasskeyFailed(
      await send(
        "POST",
        "/api/v1/account/passkeys",
        { response: fakeRegistration("cred-x", "another-challenge"), name: "X" },
        [dad.cookie, started.cookie],
      ),
      "verification-failed",
    );
    expectPasskeyFailed(
      await send(
        "POST",
        "/api/v1/account/passkeys",
        { response: fakeRegistration("cred-x", started.options.challenge), name: "X" },
        [dad.cookie],
      ),
      "challenge-invalid",
    );

    for (let index = 1; index < 20; index += 1) await addedPasskey(dad, `cred-${String(index)}`);
    expectPasskeyFailed(
      await send("POST", "/api/v1/account/passkeys/options", undefined, [dad.cookie]),
      "too-many-passkeys",
    );
  });

  it("keeps a passwordless member's only passkey", async () => {
    const dad = await family.makeSignedInMember({ role: "parent" });
    const id = await addedPasskey(dad, "cred-dad");
    const removed = await send("DELETE", "/api/v1/account/password", undefined, [dad.cookie]);
    expect(removed.statusCode, removed.body).toBe(204);

    expectProblem(
      await send("DELETE", `/api/v1/account/second-factors/${id}`, undefined, [dad.cookie]),
      409,
      problemTypes.lastSignInMethod,
    );
  });

  it("keeps an admin's last second factor, passkeys and apps counted together", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const passkeyId = await addedPasskey(admin, "cred-admin");
    const appId = (await methodsOf(admin)).secondFactors[0]?.id;
    if (appId === undefined) throw new Error("The admin has no app");

    const removedApp = await send("DELETE", `/api/v1/account/second-factors/${appId}`, undefined, [
      admin.cookie,
    ]);
    expect(removedApp.statusCode, removedApp.body).toBe(204);
    // The passkey keeps the admin's second step on, so their codes stay.
    expect(countOf("recovery_codes", admin.member.id)).toBe(10);

    expectProblem(
      await send("DELETE", `/api/v1/account/second-factors/${passkeyId}`, undefined, [
        admin.cookie,
      ]),
      409,
      problemTypes.lastSecondFactor,
    );
  });
});

describe("signing in with a passkey", () => {
  it("signs in with no username, on a shared device, never asking for a second step", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await addedPasskey(admin, "cred-admin");

    const started = await send("POST", "/api/v1/session/passkey/options");
    expect(started.statusCode, started.body).toBe(200);
    expect(started.json<{ options: PasskeyRequestOptions }>().options.allowCredentials).toBe(
      undefined,
    );

    const response = await signInWithPasskey("cred-admin", 1, true);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({
      signedIn: true,
      sharedDevice: true,
      member: { id: admin.member.id, isAdmin: true },
    });
    const token = sessionTokenOf(response);
    expect(token).toBeDefined();
    expect(response.cookies.find((each) => each.name === SESSION_COOKIE)).toBeDefined();
    expect(lastAuditEntry(family, "sign-in.succeeded")).toMatchObject({
      details: { method: "passkey", sharedDevice: true, sessionId: expect.any(String) },
      targetMemberId: admin.member.id,
    });
    expect(await sessionOf(sessionCookieHeader(token ?? ""))).toMatchObject({ signedIn: true });
  });

  it("refuses a challenge used once already, and one that expired", async () => {
    const dad = await family.makeSignedInMember({ role: "parent" });
    await addedPasskey(dad, "cred-dad");
    const started = await options("/api/v1/session/passkey/options", undefined);
    const finish = (signCount: number): Promise<LightMyRequestResponse> =>
      send(
        "POST",
        "/api/v1/session/passkey",
        { response: fakeAssertion("cred-dad", started.options.challenge, signCount) },
        [started.cookie],
      );
    expect((await finish(1)).statusCode).toBe(200);
    expectProblem(await finish(2), 401, problemTypes.signInFailed);

    const late = await options("/api/v1/session/passkey/options", undefined);
    family.clock.advance({ minutes: 5 });
    expectProblem(
      await send(
        "POST",
        "/api/v1/session/passkey",
        { response: fakeAssertion("cred-dad", late.options.challenge, 3) },
        [late.cookie],
      ),
      401,
      problemTypes.signInFailed,
    );
  });

  it("refuses a sign count that went back, an unknown passkey, a forged one and a disabled member", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const dad = await family.makeSignedInMember({ role: "parent" });
    await addedPasskey(dad, "cred-dad");
    expect((await signInWithPasskey("cred-dad", 5)).statusCode).toBe(200);

    expectProblem(await signInWithPasskey("cred-dad", 3), 401, problemTypes.signInFailed);
    expect(lastAuditEntry(family, "sign-in.failed")).toMatchObject({
      details: { method: "passkey" },
      targetMemberId: dad.member.id,
      outcome: "failed",
    });
    expectProblem(await signInWithPasskey("cred-unknown", 1), 401, problemTypes.signInFailed);
    expect(lastAuditEntry(family, "sign-in.failed")).toMatchObject({ targetMemberId: null });

    const started = await options("/api/v1/session/passkey/options", undefined);
    expectProblem(
      await send(
        "POST",
        "/api/v1/session/passkey",
        {
          response: fakeAssertion("cred-dad", started.options.challenge, 9, { forged: true }),
        },
        [started.cookie],
      ),
      401,
      problemTypes.signInFailed,
    );

    const disabled = await send(
      "PUT",
      `/api/v1/members/${dad.member.id}/disabled`,
      { disabled: true },
      [admin.cookie],
    );
    expect(disabled.statusCode, disabled.body).toBe(200);
    expectProblem(await signInWithPasskey("cred-dad", 10), 401, problemTypes.signInFailed);
  });

  it("gives no options to an address over its limit on failed sign-ins", async () => {
    const remoteAddress = family.nextAddress();
    const fromAddress = (url: string, payload?: object): Promise<LightMyRequestResponse> =>
      family.app.inject({
        method: "POST",
        url,
        headers: apiHeaders,
        remoteAddress,
        ...(payload === undefined ? {} : { payload }),
      });

    const limit = DEFAULT_SECURITY_SETTINGS.signInFailuresPerMinute;
    for (let failures = 0; failures < limit; failures += 1) {
      const failed = await fromAddress("/api/v1/session/passkey", {
        response: fakeAssertion("cred-unknown", "no-challenge", 1),
      });
      expectProblem(failed, 401, problemTypes.signInFailed);
    }

    expectProblem(
      await fromAddress("/api/v1/session/passkey/options"),
      429,
      problemTypes.rateLimited,
    );
    expect(lastAuditEntry(family, "sign-in.rate-limited").details).toMatchObject({
      limit: "address",
    });
  });

  it("signs a Parent with only a passkey in with their password with no second step and no codes", async () => {
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    await addedPasskey(dad, "cred-dad");

    const response = await signInWithPassword("dad");
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({ signedIn: true });
    expect(countOf("recovery_codes", dad.member.id)).toBe(0);
    expectProblem(
      await send("POST", "/api/v1/account/recovery-codes", undefined, [dad.cookie]),
      403,
      problemTypes.forbidden,
    );
  });
});

describe("a passkey as the second step", () => {
  it("offers a member with an app and a passkey their passkey, which finishes the sign-in", async () => {
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    await family.enrolTotp(dad);
    await addedPasskey(dad, "cred-dad");
    const mum = await family.makeSignedInMember({ role: "parent", username: "mum" });
    await addedPasskey(mum, "cred-mum");

    const challenged = await signInWithPassword("dad");
    expect(challenged.json()).toMatchObject({
      secondFactorRequired: true,
      methods: ["totp", "passkey", "recovery-code"],
    });
    const challengeCookie = challengeCookieHeader(challengeTokenOf(challenged) ?? "");

    const started = await options("/api/v1/session/second-factor/passkey/options", undefined, [
      challengeCookie,
    ]);
    expect(started.options.allowCredentials).toEqual([
      expect.objectContaining({ id: "cred-dad", type: "public-key" }),
    ]);

    // Another member's passkey counts as a wrong answer.
    expectProblem(
      await send(
        "POST",
        "/api/v1/session/second-factor",
        { method: "passkey", response: fakeAssertion("cred-mum", started.options.challenge, 1) },
        [challengeCookie, started.cookie],
      ),
      401,
      problemTypes.secondFactorFailed,
    );
    expect(lastAuditEntry(family, "sign-in.second-factor-failed")).toMatchObject({
      details: { method: "passkey", challengeVoided: false },
    });

    const again = await options("/api/v1/session/second-factor/passkey/options", undefined, [
      challengeCookie,
    ]);
    const verified = await send(
      "POST",
      "/api/v1/session/second-factor",
      { method: "passkey", response: fakeAssertion("cred-dad", again.options.challenge, 1) },
      [challengeCookie, again.cookie],
    );
    expect(verified.statusCode, verified.body).toBe(200);
    expect(verified.json()).toMatchObject({ signedIn: true, member: { id: dad.member.id } });
    expect(lastAuditEntry(family, "sign-in.succeeded")).toMatchObject({
      details: { secondFactor: "passkey" },
    });
  });

  it("needs a sign-in waiting for its second step", async () => {
    expectProblem(
      await send("POST", "/api/v1/session/second-factor/passkey/options"),
      401,
      problemTypes.signInRequired,
    );
  });
});

describe("the admin mark and passkeys", () => {
  it("keeps a Parent whose only passkey came first a Parent until they save recovery codes", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    await addedPasskey(dad, "cred-dad");

    const marked = await send("PUT", `/api/v1/members/${dad.member.id}/admin`, { isAdmin: true }, [
      admin.cookie,
    ]);
    expect(marked.statusCode, marked.body).toBe(200);
    expect((await sessionOf(dad.cookie)).member).toMatchObject({
      isAdmin: true,
      secondFactorEnrolmentRequired: true,
      recoveryCodesRequired: true,
    });
    expectProblem(
      await send("POST", "/api/v1/invitations", { role: "child" }, [dad.cookie]),
      403,
      problemTypes.secondFactorEnrolmentRequired,
    );

    const codes = await send("POST", "/api/v1/account/recovery-codes", undefined, [dad.cookie]);
    expect(codes.statusCode, codes.body).toBe(200);
    expect(codes.json<{ recoveryCodes: string[] }>().recoveryCodes).toHaveLength(10);
    expect((await sessionOf(dad.cookie)).member).toMatchObject({
      secondFactorEnrolmentRequired: false,
      recoveryCodesRequired: false,
    });
    expect(
      (await send("POST", "/api/v1/invitations", { role: "child" }, [dad.cookie])).statusCode,
    ).toBe(201);
    // An admin with a passkey answers a second step after their password.
    expect((await signInWithPassword("dad")).json()).toMatchObject({
      secondFactorRequired: true,
      methods: ["passkey", "recovery-code"],
    });

    const unmarked = await send(
      "PUT",
      `/api/v1/members/${dad.member.id}/admin`,
      { isAdmin: false },
      [admin.cookie],
    );
    expect(unmarked.statusCode, unmarked.body).toBe(200);
    expect(countOf("recovery_codes", dad.member.id)).toBe(0);
    expect(lastAuditEntry(family, "member.admin-unmarked")).toMatchObject({
      details: { recoveryCodesDeleted: true },
      targetMemberId: dad.member.id,
    });
    expect((await signInWithPassword("dad")).json()).toMatchObject({ signedIn: true });
  });

  it("gives an admin's first second factor, a passkey, its recovery codes", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const mum = await family.makeSignedInMember({ role: "parent", username: "mum" });
    const marked = await send("PUT", `/api/v1/members/${mum.member.id}/admin`, { isAdmin: true }, [
      admin.cookie,
    ]);
    expect(marked.statusCode, marked.body).toBe(200);
    expect((await sessionOf(mum.cookie)).member).toMatchObject({
      secondFactorEnrolmentRequired: true,
      recoveryCodesRequired: false,
    });

    const added = await addPasskey(mum, "cred-mum");
    expect(added.statusCode, added.body).toBe(201);
    expect(added.json<AddedSecondFactor>().recoveryCodes).toHaveLength(10);
    expect((await sessionOf(mum.cookie)).member).toMatchObject({
      secondFactorEnrolmentRequired: false,
    });
  });
});

describe("set-up and joining with a passkey", () => {
  it("sets a member up with a passkey instead of a password", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const added = await send(
      "POST",
      "/api/v1/members",
      { username: "kid", displayName: "Kid", role: "child" },
      [admin.cookie],
    );
    expect(added.statusCode, added.body).toBe(201);
    const token = setupTokenOf(added.json<{ setupLink: { url: string } }>().setupLink.url);

    const started = await options("/api/v1/setup/passkey/options", {
      token,
    });
    expect(started.options.user).toMatchObject({ name: "kid", displayName: "Kid" });
    const response = fakeRegistration("cred-kid", started.options.challenge);
    expectProblem(
      await send(
        "POST",
        "/api/v1/setup",
        { token, password: MEMBER_PASSWORD, passkey: { response } },
        [started.cookie],
      ),
      400,
      problemTypes.validationFailed,
    );

    const done = await send("POST", "/api/v1/setup", { token, passkey: { response } }, [
      started.cookie,
    ]);
    expect(done.statusCode, done.body).toBe(200);
    expect(done.json()).toMatchObject({ signedIn: true, recoveryCodes: null });
    const { member } = done.json<SignedInSession>();
    expect(passwordHashOf(member.id)).toBeNull();
    expect(countOf("recovery_codes", member.id)).toBe(0);
    expect((await signInWithPasskey("cred-kid", 1)).statusCode).toBe(200);
  });

  it("sets the first admin up with a passkey as their second factor", async () => {
    const token = setupTokenOf(family.issueFirstAdminSetupLink().url);
    const started = await options("/api/v1/setup/passkey/options", {
      token,
      username: "Founder",
      displayName: "The Founder",
    });
    const done = await send(
      "POST",
      "/api/v1/setup",
      {
        token,
        username: "Founder",
        displayName: "The Founder",
        timeZone: "UTC",
        password: MEMBER_PASSWORD,
        secondFactor: {
          passkey: { response: fakeRegistration("cred-founder", started.options.challenge) },
        },
      },
      [started.cookie],
    );
    expect(done.statusCode, done.body).toBe(200);
    expect(done.json<{ recoveryCodes: string[] }>().recoveryCodes).toHaveLength(10);
    expect(done.json()).toMatchObject({
      member: { isAdmin: true, secondFactorEnrolmentRequired: false, recoveryCodesRequired: false },
    });
    const { member } = done.json<SignedInSession>();
    const handle = family.database.sqlite
      .prepare<[string], { webauthn_user_id: Buffer | null }>(
        "SELECT webauthn_user_id FROM members WHERE id = ?",
      )
      .get(member.id)?.webauthn_user_id;
    expect(handle?.toString("base64url")).toBe(started.options.user.id);
    expect(handle).toHaveLength(32);

    expect((await signInWithPassword("founder")).json()).toMatchObject({
      secondFactorRequired: true,
      methods: ["passkey", "recovery-code"],
    });
  });

  it("joins with a passkey instead of a password", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const created = await send("POST", "/api/v1/invitations", { role: "child" }, [admin.cookie]);
    expect(created.statusCode, created.body).toBe(201);
    const token = setupTokenOf(created.json<{ url: string }>().url);
    const names = { username: "newkid", displayName: "New Kid" };

    const started = await options("/api/v1/invitations/accept/passkey/options", {
      token,
      ...names,
    });
    expectProblem(
      await send("POST", "/api/v1/invitations/accept", { token, ...names }),
      400,
      problemTypes.validationFailed,
    );
    const joined = await send(
      "POST",
      "/api/v1/invitations/accept",
      {
        token,
        ...names,
        passkey: { response: fakeRegistration("cred-newkid", started.options.challenge) },
      },
      [started.cookie],
    );
    expect(joined.statusCode, joined.body).toBe(200);
    const { member } = joined.json<SignedInSession>();
    expect(member).toMatchObject({ username: "newkid", isAdmin: false });
    expect(passwordHashOf(member.id)).toBeNull();
    expect(lastAuditEntry(family, "invitation.accepted")).toMatchObject({
      details: { method: "passkey" },
    });
    expect((await signInWithPasskey("cred-newkid", 1)).statusCode).toBe(200);
  });
});

describe("confirming a sign-in with a passkey", () => {
  it("counts as a recent sign-in again", async () => {
    const dad = await family.makeSignedInMember({ role: "parent" });
    await addedPasskey(dad, "cred-dad");
    staleSignIn();
    expectProblem(
      await send("POST", "/api/v1/account/passkeys/options", undefined, [dad.cookie]),
      403,
      problemTypes.recentSignInRequired,
    );

    const started = await options("/api/v1/session/confirm/passkey/options", undefined, [
      dad.cookie,
    ]);
    expect(started.options.allowCredentials).toEqual([expect.objectContaining({ id: "cred-dad" })]);
    const confirmed = await send(
      "POST",
      "/api/v1/session/confirm/passkey",
      { response: fakeAssertion("cred-dad", started.options.challenge, 1) },
      [dad.cookie, started.cookie],
    );
    expect(confirmed.statusCode, confirmed.body).toBe(200);
    expect(confirmed.json()).toMatchObject({
      recentSignInUntil: new Date(family.clock.now().getTime() + 10 * MINUTE_MS).toISOString(),
    });
    expect(lastAuditEntry(family, "sign-in.confirmed")).toMatchObject({
      details: { method: "passkey" },
      outcome: "succeeded",
    });
    const cookie = sessionCookieHeader(sessionTokenOf(confirmed) ?? "");
    expect(
      (await send("POST", "/api/v1/account/passkeys/options", undefined, [cookie])).statusCode,
    ).toBe(200);
  });

  it("refuses a member with no passkey, and a refused passkey", async () => {
    const dad = await family.makeSignedInMember({ role: "parent" });
    expectPasskeyFailed(
      await send("POST", "/api/v1/session/confirm/passkey/options", undefined, [dad.cookie]),
      "unknown-passkey",
    );

    await addedPasskey(dad, "cred-dad");
    const started = await options("/api/v1/session/confirm/passkey/options", undefined, [
      dad.cookie,
    ]);
    expectProblem(
      await send(
        "POST",
        "/api/v1/session/confirm/passkey",
        { response: fakeAssertion("cred-dad", started.options.challenge, 1, { forged: true }) },
        [dad.cookie, started.cookie],
      ),
      401,
      problemTypes.signInFailed,
    );
    expect(lastAuditEntry(family, "sign-in.confirmed")).toMatchObject({ outcome: "failed" });
  });
});

describe("the audit log of passkeys", () => {
  it("holds no credential id, public key or challenge", async () => {
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    await addedPasskey(dad, "cred-secret-dad");
    expect((await signInWithPasskey("cred-secret-dad", 1)).statusCode).toBe(200);
    expectProblem(await signInWithPasskey("cred-secret-dad", 1), 401, problemTypes.signInFailed);
    expect(auditEntries(family, "sign-in.succeeded").length).toBeGreaterThan(0);

    const logged = JSON.stringify(auditRows(family));
    expect(logged).not.toContain("cred-secret-dad");
    expect(logged).not.toContain(Buffer.from("cred-secret-dad").toString("base64url"));
    expect(logged).not.toContain("public-key:");
    expect(logged).not.toContain(Buffer.from("challenge-").toString("base64url").slice(0, 12));
  });
});
