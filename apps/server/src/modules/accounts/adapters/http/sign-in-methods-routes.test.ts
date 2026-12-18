import {
  problemMediaType,
  problemTypes,
  type ProblemType,
  type SignInMethods,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditEntries, lastAuditEntry } from "../../../../../test/support/audit.ts";
import {
  challengeCookieHeader,
  challengeTokenOf,
  currentTotpCode,
  makeFamily,
  MEMBER_PASSWORD,
  sessionCookieHeader,
  sessionTokenOf,
  setupSecondFactor,
  setupTokenOf,
  startSetupTotp,
  type Family,
  type SignedInTestMember,
  type TestSecondFactor,
} from "../../../../../test/support/members.ts";
import { CHALLENGE_COOKIE } from "../../../../platform/http/session-cookie.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";

const MINUTE_MS = 60 * 1000;
const STEP_MS = 30 * 1000;
const NEW_PASSWORD = "a brand new password for ola";

let family: Family;

beforeEach(async () => {
  family = await makeFamily();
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

function secondFactorOf(member: SignedInTestMember): TestSecondFactor {
  if (member.secondFactor === null) throw new Error("The member has no second factor");
  return member.secondFactor;
}

async function makeAdmin(): Promise<{ admin: SignedInTestMember; factor: TestSecondFactor }> {
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true, username: "ola" });
  return { admin, factor: secondFactorOf(admin) };
}

/** Signs `username` in with their password, answering the challenge's cookie header. */
async function challenge(
  username: string,
  options: { readonly sharedDevice?: boolean; readonly password?: string } = {},
): Promise<{ response: LightMyRequestResponse; cookie: string }> {
  const response = await send("POST", "/api/v1/session", {
    username,
    password: options.password ?? MEMBER_PASSWORD,
    ...(options.sharedDevice === undefined ? {} : { sharedDevice: options.sharedDevice }),
  });
  expect(response.statusCode, response.body).toBe(200);
  const token = challengeTokenOf(response);
  if (token === undefined) throw new Error("The sign-in set no challenge cookie");
  return { response, cookie: challengeCookieHeader(token) };
}

function answer(
  cookie: string,
  method: "totp" | "recovery-code",
  code: string,
): Promise<LightMyRequestResponse> {
  return send("POST", "/api/v1/session/second-factor", { method, code }, { cookie });
}

/** The app's code a step later than the last one used, which a replay check lets through. */
function nextCode(factor: TestSecondFactor): string {
  family.clock.advance({ ms: STEP_MS });
  return currentTotpCode(factor.setupKey, family.clock);
}

function wrongCodeFor(factor: TestSecondFactor): string {
  return currentTotpCode(factor.setupKey, family.clock) === "000000" ? "111111" : "000000";
}

function countOf(table: string, memberId: string): number {
  return (
    family.database.sqlite
      .prepare<[string], { n: number }>(`SELECT count(*) AS n FROM ${table} WHERE member_id = ?`)
      .get(memberId)?.n ?? 0
  );
}

describe("signing in with a second factor", () => {
  it("answers a challenge for 5 minutes instead of a session, which the signed-out session shows", async () => {
    await makeAdmin();
    const succeeded = auditEntries(family, "sign-in.succeeded").length;

    const { response, cookie } = await challenge("ola");

    expect(response.json()).toEqual({
      signedIn: false,
      secondFactorRequired: true,
      methods: ["totp", "recovery-code"],
      expiresAt: new Date(family.clock.now().getTime() + 5 * MINUTE_MS).toISOString(),
    });
    expect(sessionTokenOf(response)).toBeUndefined();
    expect(response.cookies.find((each) => each.name === CHALLENGE_COOKIE)).toMatchObject({
      secure: true,
      httpOnly: true,
      sameSite: "Strict",
      path: "/",
      maxAge: 5 * 60,
    });
    expect(auditEntries(family, "sign-in.succeeded")).toHaveLength(succeeded);
    expect((await send("GET", "/api/v1/session", undefined, { cookie })).json()).toMatchObject({
      signedIn: false,
      secondFactorPending: { methods: ["totp", "recovery-code"] },
    });
  });

  it("signs in with the app's code, on the kind of device the password asked for", async () => {
    const { admin, factor } = await makeAdmin();
    const { cookie } = await challenge("ola", { sharedDevice: true });

    const response = await answer(cookie, "totp", nextCode(factor));

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({
      signedIn: true,
      sharedDevice: true,
      member: { id: admin.member.id },
    });
    expect(sessionTokenOf(response)).toBeDefined();
    expect(response.cookies.find((each) => each.name === CHALLENGE_COOKIE)).toMatchObject({
      value: "",
      maxAge: 0,
    });
    expect(lastAuditEntry(family, "sign-in.succeeded").details).toMatchObject({
      sharedDevice: true,
      secondFactor: "totp",
    });
    expect(countOf("sign_in_challenges", admin.member.id)).toBe(0);
  });

  it("never takes an app's code twice, nor one of an earlier step", async () => {
    const { factor } = await makeAdmin();
    const used = nextCode(factor);
    expect((await answer((await challenge("ola")).cookie, "totp", used)).statusCode).toBe(200);

    const { cookie } = await challenge("ola");
    expectProblem(await answer(cookie, "totp", used), 401, problemTypes.secondFactorFailed);
    expect((await answer(cookie, "totp", nextCode(factor))).statusCode).toBe(200);
  });

  it("takes a recovery code once, in any case and without its hyphen", async () => {
    const { factor } = await makeAdmin();
    const [code = ""] = factor.recoveryCodes ?? [];

    const first = await answer(
      (await challenge("ola")).cookie,
      "recovery-code",
      code.replace("-", "").toUpperCase(),
    );
    expect(first.statusCode, first.body).toBe(200);
    expect(lastAuditEntry(family, "sign-in.succeeded").details).toMatchObject({
      secondFactor: "recovery-code",
    });
    expect(lastAuditEntry(family, "recovery-code.used").details).toEqual({ remaining: 9 });

    expectProblem(
      await answer((await challenge("ola")).cookie, "recovery-code", code),
      401,
      problemTypes.secondFactorFailed,
    );
  });

  it("voids the challenge at the 5th wrong code, recording each without the code", async () => {
    const { factor } = await makeAdmin();
    const { cookie } = await challenge("ola");
    const wrong = wrongCodeFor(factor);

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const response = await answer(cookie, "totp", wrong);
      expectProblem(response, 401, problemTypes.secondFactorFailed);
      expect(response.json()).toMatchObject({ reasons: ["wrong-code"] });
    }
    // The 5th tells the browser to sign in again, and clears the cookie of no more use.
    const fifth = await answer(cookie, "totp", wrong);
    expectProblem(fifth, 401, problemTypes.signInRequired);
    expect(fifth.cookies.find((each) => each.name === CHALLENGE_COOKIE)).toMatchObject({
      value: "",
      maxAge: 0,
    });
    expectProblem(
      await answer(cookie, "totp", currentTotpCode(factor.setupKey, family.clock)),
      401,
      problemTypes.signInRequired,
    );

    const failures = auditEntries(family, "sign-in.second-factor-failed");
    expect(failures.map((entry) => entry.details)).toEqual([
      ...Array.from({ length: 4 }, () => ({ method: "totp", challengeVoided: false })),
      { method: "totp", challengeVoided: true },
    ]);
    expect(JSON.stringify(failures)).not.toContain(wrong);
  });

  it("locks the account after 20 wrong codes, though each challenge began with the right password", async () => {
    const { admin, factor } = await makeAdmin();
    for (let round = 1; round <= 4; round += 1) {
      const { cookie } = await challenge("ola");
      for (let attempt = 1; attempt <= 5; attempt += 1) {
        await answer(cookie, "totp", wrongCodeFor(factor));
      }
    }

    expectProblem(
      await send("POST", "/api/v1/session", { username: "ola", password: MEMBER_PASSWORD }),
      429,
      problemTypes.rateLimited,
    );
    expect(lastAuditEntry(family, "sign-in.account-locked").targetMemberId).toBe(admin.member.id);
  });

  it("ends the challenge 5 minutes after the password", async () => {
    const { factor } = await makeAdmin();
    const { cookie } = await challenge("ola");
    family.clock.advance({ ms: 5 * MINUTE_MS });

    expectProblem(
      await answer(cookie, "totp", currentTotpCode(factor.setupKey, family.clock)),
      401,
      problemTypes.signInRequired,
    );
    expect((await send("GET", "/api/v1/session", undefined, { cookie })).json()).toMatchObject({
      secondFactorPending: null,
    });
  });

  it("answers sign-in-required without a challenge", async () => {
    expectProblem(
      await send("POST", "/api/v1/session/second-factor", { method: "totp", code: "123456" }),
      401,
      problemTypes.signInRequired,
    );
  });
});

/** A Parent marked admin in the database, without the second factor an admin needs. */
async function unenrolledAdmin(): Promise<SignedInTestMember> {
  await makeAdmin();
  const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
  family.database.sqlite.prepare("UPDATE members SET is_admin = 1 WHERE id = ?").run(dad.member.id);
  return dad;
}

describe("a member marked admin without a second factor", () => {
  it("is told to enrol on an admin route, and acts as a Parent elsewhere", async () => {
    const dad = await unenrolledAdmin();
    expect(
      (await send("GET", "/api/v1/session", undefined, { cookie: dad.cookie })).json(),
    ).toMatchObject({ member: { isAdmin: true, secondFactorEnrolmentRequired: true } });
    expectProblem(
      await send("GET", "/api/v1/invitations", undefined, { cookie: dad.cookie }),
      403,
      problemTypes.secondFactorEnrolmentRequired,
    );
    expectProblem(
      await send(
        "POST",
        "/api/v1/members",
        { username: "gran", displayName: "Gran", role: "parent" },
        { cookie: dad.cookie },
      ),
      403,
      problemTypes.secondFactorEnrolmentRequired,
    );
    expect(
      (
        await send(
          "POST",
          "/api/v1/members",
          { username: "kid", displayName: "Kid", role: "child" },
          { cookie: dad.cookie },
        )
      ).statusCode,
    ).toBe(201);
  });

  it("signs in with the password alone until they enrol", async () => {
    await unenrolledAdmin();
    const response = await send("POST", "/api/v1/session", {
      username: "dad",
      password: MEMBER_PASSWORD,
    });
    expect(response.json()).toMatchObject({ signedIn: true });
  });
});

function firstAdminSetUp(token: string, extra: object): Promise<LightMyRequestResponse> {
  return send("POST", "/api/v1/setup", {
    token,
    username: "ola",
    displayName: "Ola",
    timeZone: "UTC",
    password: MEMBER_PASSWORD,
    ...extra,
  });
}

describe("the set-up of an admin", () => {
  it("is refused without an authenticator app, keeping the link usable", async () => {
    const token = setupTokenOf(family.issueFirstAdminSetupLink().url);
    const response = await firstAdminSetUp(token, {});
    expectProblem(response, 400, problemTypes.validationFailed);
    expect((await send("POST", "/api/v1/setup-links/inspect", { token })).statusCode).toBe(200);
    expect(family.database.sqlite.prepare("SELECT id FROM members").all()).toEqual([]);
  });

  it("gives the otpauth:// link the QR code holds", async () => {
    const token = setupTokenOf(family.issueFirstAdminSetupLink().url);
    const enrolment = await startSetupTotp(family, token, family.nextAddress());
    const link = new URL(enrolment.otpauthUri);
    expect(`${link.protocol}//${link.host}`).toBe("otpauth://totp");
    expect(link.searchParams.get("secret")).toBe(enrolment.setupKey);
  });

  it("is refused with a wrong code, keeping the link usable", async () => {
    const token = setupTokenOf(family.issueFirstAdminSetupLink().url);
    const enrolment = await startSetupTotp(family, token, family.nextAddress());
    const right = currentTotpCode(enrolment.setupKey, family.clock);
    const response = await firstAdminSetUp(token, {
      secondFactor: {
        enrolmentToken: enrolment.enrolmentToken,
        code: right === "000000" ? "111111" : "000000",
      },
    });
    expectProblem(response, 422, problemTypes.secondFactorFailed);
    expect((await send("POST", "/api/v1/setup-links/inspect", { token })).statusCode).toBe(200);
  });

  it("refuses an enrolment another link started", async () => {
    const older = setupTokenOf(family.issueFirstAdminSetupLink().url);
    const enrolment = await startSetupTotp(family, older, family.nextAddress());
    const token = setupTokenOf(family.issueFirstAdminSetupLink().url);
    const response = await firstAdminSetUp(token, {
      secondFactor: setupSecondFactor(enrolment, family.clock),
    });
    expectProblem(response, 422, problemTypes.secondFactorFailed);
    expect(response.json()).toMatchObject({ reasons: ["enrolment-expired"] });
  });

  it("takes the code the check confirmed however long the rest of set-up takes", async () => {
    const token = setupTokenOf(family.issueFirstAdminSetupLink().url);
    const enrolment = await startSetupTotp(family, token, family.nextAddress());
    const code = currentTotpCode(enrolment.setupKey, family.clock);
    const checked = await send("POST", "/api/v1/setup/second-factor/check", {
      token,
      enrolmentToken: enrolment.enrolmentToken,
      code,
    });
    expect(checked.statusCode, checked.body).toBe(200);
    const { enrolmentToken } = checked.json<{ enrolmentToken: string }>();

    family.clock.advance({ ms: 20 * MINUTE_MS });
    const response = await firstAdminSetUp(token, { secondFactor: { enrolmentToken, code } });

    expect(response.statusCode, response.body).toBe(200);
    const { recoveryCodes } = response.json<{ recoveryCodes: string[] }>();
    expect(recoveryCodes).toHaveLength(10);
    for (const each of recoveryCodes) expect(each).toMatch(/^[a-z2-7]{5}-[a-z2-7]{5}$/);
  });

  it("checks a wrong code as second-factor-failed", async () => {
    const token = setupTokenOf(family.issueFirstAdminSetupLink().url);
    const enrolment = await startSetupTotp(family, token, family.nextAddress());
    const right = currentTotpCode(enrolment.setupKey, family.clock);
    expectProblem(
      await send("POST", "/api/v1/setup/second-factor/check", {
        token,
        enrolmentToken: enrolment.enrolmentToken,
        code: right === "000000" ? "111111" : "000000",
      }),
      422,
      problemTypes.secondFactorFailed,
    );
  });

  it("enrols nothing for a member's link", async () => {
    const { admin } = await makeAdmin();
    const added = await send(
      "POST",
      "/api/v1/members",
      { username: "dad", displayName: "Dad", role: "parent" },
      { cookie: admin.cookie },
    );
    const token = setupTokenOf(added.json<{ setupLink: { url: string } }>().setupLink.url);
    expectProblem(
      await send("POST", "/api/v1/setup/second-factor/start", { token }),
      400,
      problemTypes.setupLinkInvalid,
    );
    const setUp = await send("POST", "/api/v1/setup", { token, password: MEMBER_PASSWORD });
    expect(setUp.statusCode, setUp.body).toBe(200);
    expect(setUp.json()).toMatchObject({ recoveryCodes: null });
  });
});

async function methodsOf(member: SignedInTestMember): Promise<SignInMethods> {
  const response = await send("GET", "/api/v1/account/sign-in-methods", undefined, {
    cookie: member.cookie,
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json<SignInMethods>();
}

describe("Account › Sign-in methods", () => {
  it("lists an admin's password, authenticator app and recovery codes left", async () => {
    const { admin } = await makeAdmin();
    expect(await methodsOf(admin)).toEqual({
      methods: [{ kind: "password" }],
      secondFactors: [
        {
          id: expect.any(String),
          kind: "totp",
          name: "Authenticator app",
          createdAt: family.clock.now().toISOString(),
          lastUsedAt: null,
        },
      ],
      recoveryCodesLeft: 10,
      secondFactorRequired: true,
      secondStepRequired: true,
    });
  });

  it("adds a member's first app with 10 recovery codes, and another without", async () => {
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    expect(await methodsOf(dad)).toMatchObject({ secondFactors: [], recoveryCodesLeft: 0 });

    const first = await family.enrolTotp(dad);
    expect(first.recoveryCodes).toHaveLength(10);
    family.clock.advance({ ms: STEP_MS });
    const second = await family.enrolTotp(dad);
    expect(second.recoveryCodes).toBeNull();

    expect(await methodsOf(dad)).toMatchObject({
      secondFactors: [{ name: "Test phone" }, { name: "Test phone" }],
      recoveryCodesLeft: 10,
      secondFactorRequired: false,
    });
    expect(auditEntries(family, "recovery-codes.generated")).toHaveLength(2);
    expect(
      auditEntries(family, "second-factor.added").filter(
        (entry) => entry.targetMemberId === dad.member.id,
      ),
    ).toHaveLength(2);
    // Their sign-in asks for a code from now on.
    expect((await challenge("dad")).response.json()).toMatchObject({ secondFactorRequired: true });
  });

  it("refuses a wrong first code, an expired enrolment and another member's", async () => {
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    const mum = await family.makeSignedInMember({ role: "parent", username: "mum" });
    const start = async (member: SignedInTestMember) =>
      (
        await send("POST", "/api/v1/account/second-factors/totp/start", undefined, {
          cookie: member.cookie,
        })
      ).json<{ enrolmentToken: string; setupKey: string; qrCode: string; otpauthUri: string }>();
    const add = (member: SignedInTestMember, enrolmentToken: string, code: string) =>
      send(
        "POST",
        "/api/v1/account/second-factors/totp",
        { enrolmentToken, code, name: "Phone" },
        { cookie: member.cookie },
      );

    const enrolment = await start(dad);
    expect(enrolment.qrCode).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(new URL(enrolment.otpauthUri).searchParams.get("secret")).toBe(enrolment.setupKey);
    const code = currentTotpCode(enrolment.setupKey, family.clock);
    const wrong = await add(dad, enrolment.enrolmentToken, code === "000000" ? "111111" : "000000");
    expectProblem(wrong, 422, problemTypes.secondFactorFailed);
    expect(wrong.json()).toMatchObject({ reasons: ["wrong-code"] });

    const foreign = await add(mum, enrolment.enrolmentToken, code);
    expect(foreign.json()).toMatchObject({ reasons: ["enrolment-expired"] });

    family.clock.advance({ ms: 15 * MINUTE_MS });
    // The sign-in is no longer recent either: confirming it again leaves the enrolment expired.
    const confirmed = await send(
      "POST",
      "/api/v1/session/confirm",
      { password: MEMBER_PASSWORD },
      {
        cookie: dad.cookie,
      },
    );
    expect(confirmed.statusCode, confirmed.body).toBe(200);
    const recent = { ...dad, cookie: sessionCookieHeader(sessionTokenOf(confirmed) ?? "") };
    const expired = await add(
      recent,
      enrolment.enrolmentToken,
      currentTotpCode(enrolment.setupKey, family.clock),
    );
    expect(expired.json()).toMatchObject({ reasons: ["enrolment-expired"] });
    expect(countOf("second_factors", dad.member.id)).toBe(0);
  });

  it("needs a recent sign-in to change anything", async () => {
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad", recent: false });
    expectProblem(
      await send("POST", "/api/v1/account/second-factors/totp/start", undefined, {
        cookie: dad.cookie,
      }),
      403,
      problemTypes.recentSignInRequired,
    );
    expectProblem(
      await send(
        "PUT",
        "/api/v1/account/password",
        { password: NEW_PASSWORD },
        {
          cookie: dad.cookie,
        },
      ),
      403,
      problemTypes.recentSignInRequired,
    );
  });

  it("keeps an admin's last second factor, and lets one of two go", async () => {
    const { admin } = await makeAdmin();
    const [only] = (await methodsOf(admin)).secondFactors;
    const remove = (id: string) =>
      send("DELETE", `/api/v1/account/second-factors/${id}`, undefined, { cookie: admin.cookie });

    expectProblem(await remove(only?.id ?? ""), 409, problemTypes.lastSecondFactor);

    family.clock.advance({ ms: STEP_MS });
    await family.enrolTotp(admin);
    expect((await remove(only?.id ?? "")).statusCode).toBe(204);
    expect(await methodsOf(admin)).toMatchObject({
      secondFactors: [{ name: "Test phone" }],
      recoveryCodesLeft: 10,
    });
    expect(lastAuditEntry(family, "second-factor.removed").details).toEqual({
      secondFactorId: only?.id,
      kind: "totp",
    });
    expectProblem(await remove(only?.id ?? ""), 404, problemTypes.notFound);
  });

  it("removes a member's recovery codes with their last second factor", async () => {
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    await family.enrolTotp(dad);
    const [factor] = (await methodsOf(dad)).secondFactors;
    const removed = await send(
      "DELETE",
      `/api/v1/account/second-factors/${factor?.id ?? ""}`,
      undefined,
      { cookie: dad.cookie },
    );
    expect(removed.statusCode, removed.body).toBe(204);
    expect(await methodsOf(dad)).toMatchObject({ secondFactors: [], recoveryCodesLeft: 0 });
    expect(countOf("recovery_codes", dad.member.id)).toBe(0);
    expect(
      (
        await send("POST", "/api/v1/session", { username: "dad", password: MEMBER_PASSWORD })
      ).json(),
    ).toMatchObject({ signedIn: true });
  });

  it("replaces every recovery code at once", async () => {
    const { admin, factor } = await makeAdmin();
    const regenerated = await send("POST", "/api/v1/account/recovery-codes", undefined, {
      cookie: admin.cookie,
    });
    expect(regenerated.statusCode, regenerated.body).toBe(200);
    const { recoveryCodes } = regenerated.json<{ recoveryCodes: string[] }>();
    expect(recoveryCodes).toHaveLength(10);
    expect(lastAuditEntry(family, "recovery-codes.generated").details).toEqual({
      reason: "regenerated",
    });

    const [old = ""] = factor.recoveryCodes ?? [];
    expectProblem(
      await answer((await challenge("ola")).cookie, "recovery-code", old),
      401,
      problemTypes.secondFactorFailed,
    );
    const [fresh = ""] = recoveryCodes;
    expect((await answer((await challenge("ola")).cookie, "recovery-code", fresh)).statusCode).toBe(
      200,
    );
  });

  it("makes no recovery codes for a member without a second factor", async () => {
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    expectProblem(
      await send("POST", "/api/v1/account/recovery-codes", undefined, { cookie: dad.cookie }),
      403,
      problemTypes.forbidden,
    );
  });

  it("changes the password: the other sessions end, this one goes on under a new token", async () => {
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    const other = await send("POST", "/api/v1/session", {
      username: "dad",
      password: MEMBER_PASSWORD,
    });
    const otherCookie = sessionCookieHeader(sessionTokenOf(other) ?? "");

    const changed = await send(
      "PUT",
      "/api/v1/account/password",
      { password: NEW_PASSWORD },
      {
        cookie: dad.cookie,
      },
    );

    expect(changed.statusCode, changed.body).toBe(204);
    const renewed = sessionTokenOf(changed);
    expect(renewed).toBeDefined();
    expect(renewed).not.toBe(dad.token);
    const signedIn = async (cookie: string) =>
      (await send("GET", "/api/v1/session", undefined, { cookie })).json<{ signedIn: boolean }>()
        .signedIn;
    expect(await signedIn(dad.cookie)).toBe(false);
    expect(await signedIn(otherCookie)).toBe(false);
    expect(await signedIn(sessionCookieHeader(renewed ?? ""))).toBe(true);

    expectProblem(
      await send("POST", "/api/v1/session", { username: "dad", password: MEMBER_PASSWORD }),
      401,
      problemTypes.signInFailed,
    );
    expect(
      (await send("POST", "/api/v1/session", { username: "dad", password: NEW_PASSWORD }))
        .statusCode,
    ).toBe(200);
    expect(lastAuditEntry(family, "password.changed").details).toEqual({
      reason: "changed",
      sessionsEnded: 1,
    });
    expect(JSON.stringify(auditEntries(family))).not.toContain(NEW_PASSWORD);
  });

  it("refuses a password the rules don't allow, or the same one", async () => {
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    const change = (password: string) =>
      send("PUT", "/api/v1/account/password", { password }, { cookie: dad.cookie });
    const short = await change("short");
    expectProblem(short, 422, problemTypes.passwordRejected);
    expect(short.json()).toMatchObject({ reasons: ["too-short"] });
    const same = await change(MEMBER_PASSWORD);
    expectProblem(same, 422, problemTypes.passwordRejected);
    expect(same.json()).toMatchObject({ reasons: ["unchanged"] });
  });

  it("keeps a password that is the only way of signing in", async () => {
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    expectProblem(
      await send("DELETE", "/api/v1/account/password", undefined, { cookie: dad.cookie }),
      409,
      problemTypes.lastSignInMethod,
    );
    expect(auditEntries(family, "password.removed")).toEqual([]);
  });
});
