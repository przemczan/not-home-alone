import { problemMediaType, problemTypes, type ProblemType } from "@nothomealone/contracts";
import type { LightMyRequestResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
  sha256,
  startSetupTotp,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import {
  auditEntries,
  auditRows,
  lastAuditEntry,
  TEST_USER_AGENT,
} from "../../../../../test/support/audit.ts";
import { systemClock, type Clock } from "../../../../platform/clock.ts";
import { loadConfig } from "../../../../platform/config.ts";
import { SESSION_COOKIE } from "../../../../platform/http/session-cookie.ts";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { FakePasswordHasher } from "../../../../test-support/fake-password-hasher.ts";
import { apiHeaders, buildTestApp, type TestApp } from "../../../../test-support/test-app.ts";
import { AdminAlreadyExists } from "../../index.ts";
import { PasswordHashingBusy } from "../../ports/password-hasher.ts";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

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
  readonly headers?: Record<string, string>;
}

function get(url: string, call: Call = {}): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method: "GET",
    url,
    headers: { ...(call.cookie === undefined ? {} : { cookie: call.cookie }), ...call.headers },
    ...(call.remoteAddress === undefined ? {} : { remoteAddress: call.remoteAddress }),
  });
}

function send(
  method: "POST" | "DELETE",
  url: string,
  payload?: object,
  call: Call = {},
): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method,
    url,
    headers: {
      ...apiHeaders,
      ...(call.cookie === undefined ? {} : { cookie: call.cookie }),
      ...call.headers,
    },
    ...(payload === undefined ? {} : { payload }),
    ...(call.remoteAddress === undefined ? {} : { remoteAddress: call.remoteAddress }),
  });
}

const post = (url: string, payload: object, call?: Call) => send("POST", url, payload, call);

function expectProblem(response: LightMyRequestResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json()).toMatchObject({ type, status });
}

function sessionRows(): { id: string; token_hash: Buffer }[] {
  return family.database.sqlite
    .prepare<[], { id: string; token_hash: Buffer }>("SELECT id, token_hash FROM sessions")
    .all();
}

function sessionIdOf(token: string): string | undefined {
  return sessionRows().find((row) => row.token_hash.equals(sha256(token)))?.id;
}

async function signIn(
  username: string,
  password: string,
  remoteAddress = family.nextAddress(),
): Promise<LightMyRequestResponse> {
  return post("/api/v1/session", { username, password }, { remoteAddress });
}

/** The `secondFactor` an admin's set-up link asks for, as the admin's authenticator app answers. */
async function adminSecondFactor(
  token: string,
  testApp: Pick<TestApp, "app"> = family,
  clock: Clock = family.clock,
): Promise<{ enrolmentToken: string; code: string }> {
  return setupSecondFactor(await startSetupTotp(testApp, token, family.nextAddress()), clock);
}

/** Adds a member as `by`, answering the added member and their set-up link's token. */
async function addMember(
  by: SignedInTestMember,
  details: { username: string; displayName: string; role: "parent" | "child" },
): Promise<{ id: string; token: string; url: string; expiresAt: string }> {
  const response = await post("/api/v1/members", details, { cookie: by.cookie });
  expect(response.statusCode, response.body).toBe(201);
  const body = response.json<{
    member: { id: string };
    setupLink: { url: string; expiresAt: string };
  }>();
  return {
    id: body.member.id,
    token: setupTokenOf(body.setupLink.url),
    url: body.setupLink.url,
    expiresAt: body.setupLink.expiresAt,
  };
}

describe("GET /api/v1/session", () => {
  it("answers signed out, waiting for set-up, until an admin exists", async () => {
    const before = await get("/api/v1/session");
    expect(before.statusCode).toBe(200);
    expect(before.json()).toEqual({ signedIn: false, needsSetup: true, secondFactorPending: null });

    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    expect((await get("/api/v1/session")).json()).toEqual({
      signedIn: false,
      needsSetup: false,
      secondFactorPending: null,
    });
  });

  it("answers the signed-in member and until when their sign-in counts as recent", async () => {
    const admin = await family.makeSignedInMember({
      role: "parent",
      isAdmin: true,
      username: "Mum",
      displayName: "Mum",
    });
    const response = await get("/api/v1/session", { cookie: admin.cookie });
    expect(response.json()).toEqual({
      signedIn: true,
      member: {
        id: admin.member.id,
        username: "mum",
        displayName: "Mum",
        role: "parent",
        isAdmin: true,
        language: null,
        colour: "red",
        customColour: null,
        avatarUrl: null,
        passwordChangeRequired: false,
        secondFactorEnrolmentRequired: false,
        recoveryCodesRequired: false,
      },
      sharedDevice: false,
      recentSignInUntil: new Date(family.clock.now().getTime() + 10 * 60 * 1000).toISOString(),
      family: { name: null, timeZone: expect.any(String) },
    });
  });

  it("answers signed out for an unknown token", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const response = await get("/api/v1/session", { cookie: sessionCookieHeader("made-up") });
    expect(response.json()).toEqual({
      signedIn: false,
      needsSetup: false,
      secondFactorPending: null,
    });
  });
});

describe("the first admin's set-up", () => {
  it("sets up a Parent marked admin through the server command's link, and signs them in", async () => {
    const link = family.issueFirstAdminSetupLink();
    expect(link.url).toMatch(new RegExp(`^${family.origin}/setup#[A-Za-z0-9_-]{43}$`));
    expect(link.expiresAt.getTime() - family.clock.now().getTime()).toBe(HOUR_MS);
    const token = setupTokenOf(link.url);

    const inspected = await post("/api/v1/setup-links/inspect", { token });
    expect(inspected.statusCode).toBe(200);
    expect(inspected.json()).toEqual({
      purpose: "first-admin",
      familyName: null,
      serverTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });

    const response = await post("/api/v1/setup", {
      token,
      username: "Ola.K",
      displayName: "  Ola  ",
      timeZone: "Europe/Warsaw",
      password: MEMBER_PASSWORD,
      secondFactor: await adminSecondFactor(token),
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({
      signedIn: true,
      member: {
        username: "ola.k",
        displayName: "Ola",
        role: "parent",
        isAdmin: true,
        secondFactorEnrolmentRequired: false,
        recoveryCodesRequired: false,
      },
      recoveryCodes: expect.any(Array),
    });
    const sessionToken = sessionTokenOf(response);
    expect(sessionToken).toBeDefined();
    const session = await get("/api/v1/session", {
      cookie: sessionCookieHeader(sessionToken ?? ""),
    });
    expect(session.json()).toMatchObject({ signedIn: true, member: { username: "ola.k" } });
    expect((await get("/api/v1/session")).json()).toEqual({
      signedIn: false,
      needsSetup: false,
      secondFactorPending: null,
    });
  });

  it("stores the link's token only as its SHA-256", () => {
    const token = setupTokenOf(family.issueFirstAdminSetupLink().url);
    const rows = family.database.sqlite
      .prepare<[], Record<string, unknown>>("SELECT * FROM setup_links")
      .all();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.["token_hash"]).toEqual(sha256(token));
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it("works once only", async () => {
    const token = setupTokenOf(family.issueFirstAdminSetupLink().url);
    const details = {
      token,
      username: "ola",
      displayName: "Ola",
      timeZone: "Europe/Warsaw",
      password: MEMBER_PASSWORD,
      secondFactor: await adminSecondFactor(token),
    };
    expect((await post("/api/v1/setup", details)).statusCode).toBe(200);

    expectProblem(await post("/api/v1/setup", details), 400, problemTypes.setupLinkInvalid);
    expectProblem(
      await post("/api/v1/setup-links/inspect", { token }),
      400,
      problemTypes.setupLinkInvalid,
    );
  });

  it("is refused once an admin exists, by the server command and by an older link", async () => {
    const token = setupTokenOf(family.issueFirstAdminSetupLink().url);
    family.database.sqlite
      .prepare(
        "INSERT INTO members (id, family_id, username, display_name, role, is_admin, password_hash, created_at, colour) VALUES (?, ?, 'other', 'Other', 'parent', 1, NULL, 0, 'red')",
      )
      .run("00000000-0000-4000-8000-000000000001", family.familyId);

    expect(() => family.issueFirstAdminSetupLink()).toThrow(AdminAlreadyExists);
    expectProblem(
      await post("/api/v1/setup-links/inspect", { token }),
      400,
      problemTypes.setupLinkInvalid,
    );
    expectProblem(
      await post("/api/v1/setup", {
        token,
        username: "ola",
        displayName: "Ola",
        timeZone: "Europe/Warsaw",
        password: MEMBER_PASSWORD,
      }),
      400,
      problemTypes.setupLinkInvalid,
    );
  });

  it("voids an older unused link when the command issues a new one", async () => {
    const older = setupTokenOf(family.issueFirstAdminSetupLink().url);
    const newer = setupTokenOf(family.issueFirstAdminSetupLink().url);
    expectProblem(
      await post("/api/v1/setup-links/inspect", { token: older }),
      400,
      problemTypes.setupLinkInvalid,
    );
    expect((await post("/api/v1/setup-links/inspect", { token: newer })).statusCode).toBe(200);
  });

  it("expires an hour after it was issued", async () => {
    const token = setupTokenOf(family.issueFirstAdminSetupLink().url);
    family.clock.advance({ ms: HOUR_MS - 1 });
    expect((await post("/api/v1/setup-links/inspect", { token })).statusCode).toBe(200);
    family.clock.advance({ ms: 1 });
    expectProblem(
      await post("/api/v1/setup-links/inspect", { token }),
      400,
      problemTypes.setupLinkInvalid,
    );
    expectProblem(
      await post("/api/v1/setup", {
        token,
        username: "ola",
        displayName: "Ola",
        timeZone: "Europe/Warsaw",
        password: MEMBER_PASSWORD,
      }),
      400,
      problemTypes.setupLinkInvalid,
    );
  });

  it("refuses an unknown token", async () => {
    expectProblem(
      await post("/api/v1/setup-links/inspect", { token: "made-up" }),
      400,
      problemTypes.setupLinkInvalid,
    );
  });

  it("needs a username and a display name from the first admin", async () => {
    const token = setupTokenOf(family.issueFirstAdminSetupLink().url);
    expectProblem(
      await post("/api/v1/setup", { token, password: MEMBER_PASSWORD }),
      400,
      problemTypes.validationFailed,
    );
    // The link wasn't used up.
    expect((await post("/api/v1/setup-links/inspect", { token })).statusCode).toBe(200);
  });

  it("refuses a password the rules don't allow, with each reason, and keeps the link usable", async () => {
    const token = setupTokenOf(family.issueFirstAdminSetupLink().url);
    const details = {
      token,
      username: "ola",
      displayName: "Ola",
      timeZone: "Europe/Warsaw",
      secondFactor: await adminSecondFactor(token),
    };

    const short = await post("/api/v1/setup", { ...details, password: "short" });
    expectProblem(short, 422, problemTypes.passwordRejected);
    expect(short.json()).toMatchObject({ reasons: ["too-short"] });
    const long = await post("/api/v1/setup", { ...details, password: "x".repeat(257) });
    expect(long.json()).toMatchObject({ reasons: ["too-long"] });
    const breached = await post("/api/v1/setup", { ...details, password: "password1234" });
    expectProblem(breached, 422, problemTypes.passwordRejected);
    expect(breached.json()).toMatchObject({ reasons: ["breached"] });

    expect(
      (await post("/api/v1/setup", { ...details, password: MEMBER_PASSWORD })).statusCode,
    ).toBe(200);
  });

  it("limits set-up link tries to 20 a minute per address", async () => {
    const remoteAddress = "203.0.113.20";
    for (let i = 0; i < 20; i += 1) {
      const response = await post("/api/v1/setup-links/inspect", { token: "x" }, { remoteAddress });
      expect(response.statusCode).toBe(400);
    }
    const limited = await post("/api/v1/setup-links/inspect", { token: "x" }, { remoteAddress });
    expectProblem(limited, 429, problemTypes.rateLimited);
    expect(limited.headers["retry-after"]).toBe("60");
  });
});

describe("the setup-link server command's link", () => {
  let server: TestApp;
  afterEach(async () => {
    await server.close();
  });

  it("points to PUBLIC_ORIGIN, and is refused once an admin exists", async () => {
    server = await buildTestApp({
      config: loadConfig({ PUBLIC_ORIGIN: "https://home.example.org" }),
      passwordHasher: new FakePasswordHasher(),
    });
    const link = server.issueFirstAdminSetupLink();
    expect(link.url).toMatch(/^https:\/\/home\.example\.org\/setup#[A-Za-z0-9_-]{43}$/);
    const token = setupTokenOf(link.url);
    const enrolment = await server.app.inject({
      method: "POST",
      url: "/api/v1/setup/second-factor/start",
      headers: { ...apiHeaders, origin: "https://home.example.org" },
      payload: { token },
    });
    expect(enrolment.statusCode, enrolment.body).toBe(200);

    const response = await server.app.inject({
      method: "POST",
      url: "/api/v1/setup",
      headers: { ...apiHeaders, origin: "https://home.example.org" },
      payload: {
        token,
        username: "ola",
        displayName: "Ola",
        timeZone: "Europe/Warsaw",
        password: MEMBER_PASSWORD,
        secondFactor: setupSecondFactor(
          enrolment.json<{ enrolmentToken: string; setupKey: string }>(),
          systemClock,
        ),
      },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(() => server.issueFirstAdminSetupLink()).toThrow(
      "An admin exists already; an admin adds every other member.",
    );
  });

  it("stores the first admin's password as argon2id with the real hasher", async () => {
    server = await buildTestApp();
    const token = setupTokenOf(server.issueFirstAdminSetupLink().url);
    const response = await server.app.inject({
      method: "POST",
      url: "/api/v1/setup",
      headers: apiHeaders,
      payload: {
        token,
        username: "ola",
        displayName: "Ola",
        timeZone: "Europe/Warsaw",
        password: MEMBER_PASSWORD,
        secondFactor: await adminSecondFactor(token, server, systemClock),
      },
    });
    expect(response.statusCode, response.body).toBe(200);
    const row = server.database.sqlite
      .prepare<[], { password_hash: string }>("SELECT password_hash FROM members")
      .get();
    expect(row?.password_hash.startsWith("$argon2id$v=19$m=19456,t=2,p=1$")).toBe(true);

    const signedIn = await server.app.inject({
      method: "POST",
      url: "/api/v1/session",
      headers: apiHeaders,
      payload: { username: "ola", password: MEMBER_PASSWORD },
    });
    expect(signedIn.statusCode).toBe(200);
  });
});

describe("POST /api/v1/session (sign-in)", () => {
  it("signs in with the username in any case and sets the session cookie", async () => {
    const parent = await family.makeSignedInMember({ role: "parent", username: "ola" });
    const response = await signIn("OLA", MEMBER_PASSWORD);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ signedIn: true, member: { id: parent.member.id } });
    expect(sessionTokenOf(response)).toBeDefined();
  });

  it("fails the same way for an unknown username, a wrong password and a member without one", async () => {
    const admin = await family.makeSignedInMember({
      role: "parent",
      isAdmin: true,
      username: "ola",
    });
    await addMember(admin, { username: "kid", displayName: "Kid", role: "child" });

    const unknown = await signIn("nobody", MEMBER_PASSWORD);
    const wrong = await signIn("ola", "not the right password");
    const noPassword = await signIn("kid", MEMBER_PASSWORD);
    const impossible = await signIn("x", MEMBER_PASSWORD);
    for (const response of [unknown, wrong, noPassword, impossible]) {
      expectProblem(response, 401, problemTypes.signInFailed);
      expect(response.body).toBe(unknown.body);
      expect(response.headers["set-cookie"]).toBeUndefined();
    }
    // An unknown member costs a password check too.
    expect(family.hasher.calls.verifyDummy).toBe(3);
  });

  it("refuses an address after 30 failed sign-ins within a minute, then lets it in again", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true, username: "ola" });
    const remoteAddress = "203.0.113.30";
    // A spray across usernames, so no account's own delay comes first.
    for (let i = 0; i < 30; i += 1) {
      expectProblem(
        await signIn(`sprayed${String(i)}`, "wrong password!", remoteAddress),
        401,
        problemTypes.signInFailed,
      );
    }
    const limited = await signIn("ola", MEMBER_PASSWORD, remoteAddress);
    expectProblem(limited, 429, problemTypes.rateLimited);
    expect(limited.headers["retry-after"]).toBe("60");
    // Another address is not held back.
    expect((await signIn("ola", MEMBER_PASSWORD, "203.0.113.31")).statusCode).toBe(200);

    family.clock.advance({ minutes: 1 });
    expect((await signIn("ola", MEMBER_PASSWORD, remoteAddress)).statusCode).toBe(200);
  });

  it("counts one IPv6 /64 as one address", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true, username: "ola" });
    for (let i = 0; i < 30; i += 1) {
      await signIn("ola", "wrong password!", `2001:db8:1:2::${String(i + 1)}`);
    }
    expectProblem(
      await signIn("ola", MEMBER_PASSWORD, "2001:db8:1:2::ffff"),
      429,
      problemTypes.rateLimited,
    );
    expect((await signIn("ola", MEMBER_PASSWORD, "2001:db8:1:3::1")).statusCode).toBe(200);
  });

  it("answers 503 busy with Retry-After when passwords wait too long to be checked", async () => {
    class BusyHasher extends FakePasswordHasher {
      override async verify(): Promise<boolean> {
        throw new PasswordHashingBusy(5);
      }
    }
    const server = await buildTestApp({ passwordHasher: new BusyHasher() });
    try {
      const token = setupTokenOf(server.issueFirstAdminSetupLink().url);
      const setUp = await server.app.inject({
        method: "POST",
        url: "/api/v1/setup",
        headers: apiHeaders,
        payload: {
          token,
          username: "ola",
          displayName: "Ola",
          timeZone: "Europe/Warsaw",
          password: MEMBER_PASSWORD,
          secondFactor: await adminSecondFactor(token, server, systemClock),
        },
      });
      expect(setUp.statusCode, setUp.body).toBe(200);
      const response = await server.app.inject({
        method: "POST",
        url: "/api/v1/session",
        headers: apiHeaders,
        payload: { username: "ola", password: MEMBER_PASSWORD },
      });
      expect(response.statusCode).toBe(503);
      expect(response.json()).toMatchObject({ type: problemTypes.busy });
      expect(response.headers["retry-after"]).toBe("5");
    } finally {
      await server.close();
    }
  });

  it("ends the session the browser had before", async () => {
    const parent = await family.makeSignedInMember({ role: "parent", username: "ola" });
    const ended: string[] = [];
    family.sessionEnded.onSessionEnded((id) => ended.push(id));
    const before = sessionIdOf(parent.token);

    const response = await post(
      "/api/v1/session",
      { username: "ola", password: MEMBER_PASSWORD },
      { cookie: parent.cookie },
    );
    expect(response.statusCode).toBe(200);
    expect(ended).toEqual([before]);
    expect((await get("/api/v1/session", { cookie: parent.cookie })).json()).toMatchObject({
      signedIn: false,
    });
  });
});

describe("the session cookie", () => {
  it("is __Host-nha_session: Secure, HttpOnly, SameSite=Strict, Path=/, for 180 days", async () => {
    await family.makeSignedInMember({ role: "parent", username: "ola" });
    const response = await signIn("ola", MEMBER_PASSWORD);
    const cookies = response.cookies.filter((cookie) => cookie.name === SESSION_COOKIE);
    expect(cookies).toHaveLength(1);
    expect(cookies[0]).toMatchObject({
      name: "__Host-nha_session",
      secure: true,
      httpOnly: true,
      sameSite: "Strict",
      path: "/",
      maxAge: 180 * 24 * 60 * 60,
    });
    expect(cookies[0]?.domain).toBeUndefined();
    expect(cookies[0]?.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("is kept in the sessions table only as its SHA-256", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const rows = family.database.sqlite
      .prepare<[], Record<string, unknown>>("SELECT * FROM sessions")
      .all();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.["token_hash"]).toEqual(sha256(admin.token));
    expect(JSON.stringify(rows)).not.toContain(admin.token);
  });

  it("ends 30 days after the session's last use", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ended: string[] = [];
    family.sessionEnded.onSessionEnded((id) => ended.push(id));
    const sessionId = sessionIdOf(admin.token);

    family.clock.advance({ ms: 30 * DAY_MS - 1 });
    expect((await get("/api/v1/members", { cookie: admin.cookie })).statusCode).toBe(200);
    // Used just now: another 30 days from here.
    family.clock.advance({ ms: 30 * DAY_MS - 1 });
    expect((await get("/api/v1/members", { cookie: admin.cookie })).statusCode).toBe(200);
    family.clock.advance({ ms: 30 * DAY_MS });

    expectProblem(
      await get("/api/v1/members", { cookie: admin.cookie }),
      401,
      problemTypes.signInRequired,
    );
    expect(ended).toEqual([sessionId]);
    expect(sessionRows()).toEqual([]);
  });

  it("ends 180 days after sign-in, however often it is used", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    for (let day = 20; day < 180; day += 20) {
      family.clock.advance({ days: 20 });
      expect((await get("/api/v1/session", { cookie: admin.cookie })).json()).toMatchObject({
        signedIn: true,
      });
    }
    family.clock.advance({ days: 20 });
    expect((await get("/api/v1/session", { cookie: admin.cookie })).json()).toEqual({
      signedIn: false,
      needsSetup: false,
      secondFactorPending: null,
    });
  });
});

describe("members", () => {
  it("needs a sign-in to list them", async () => {
    expectProblem(await get("/api/v1/members"), 401, problemTypes.signInRequired);
  });

  it("lists every member's id, username, display name, role, admin mark, state, colour, avatar and birthday to any member", async () => {
    const admin = await family.makeSignedInMember({
      role: "parent",
      isAdmin: true,
      username: "mum",
      displayName: "Mum",
    });
    const parent = await family.makeSignedInMember({
      role: "parent",
      username: "dad",
      displayName: "Dad",
    });
    const child = await family.makeSignedInMember({
      role: "child",
      username: "kid",
      displayName: "Kid",
    });

    const response = await get("/api/v1/members", { cookie: child.cookie });
    expect(response.statusCode).toBe(200);
    const { members } = response.json<{ members: unknown[] }>();
    expect(members).toHaveLength(3);
    expect(members).toEqual(
      expect.arrayContaining([
        {
          id: admin.member.id,
          username: "mum",
          displayName: "Mum",
          role: "parent",
          isAdmin: true,
          state: "active",
          colour: "red",
          customColour: null,
          avatarUrl: null,
          birthday: null,
        },
        {
          id: parent.member.id,
          username: "dad",
          displayName: "Dad",
          role: "parent",
          isAdmin: false,
          state: "active",
          colour: "orange",
          customColour: null,
          avatarUrl: null,
          birthday: null,
        },
        {
          id: child.member.id,
          username: "kid",
          displayName: "Kid",
          role: "child",
          isAdmin: false,
          state: "active",
          colour: "yellow",
          customColour: null,
          avatarUrl: null,
          birthday: null,
        },
      ]),
    );
  });

  it("refuses a Child adding anyone", async () => {
    const child = await family.makeSignedInMember({ role: "child" });
    expectProblem(
      await post(
        "/api/v1/members",
        { username: "another", displayName: "Another", role: "child" },
        { cookie: child.cookie },
      ),
      403,
      problemTypes.forbidden,
    );
  });

  it("lets a Parent who isn't an admin add a Child, but not a Parent", async () => {
    const parent = await family.makeSignedInMember({ role: "parent" });
    expectProblem(
      await post(
        "/api/v1/members",
        { username: "another", displayName: "Another", role: "parent" },
        { cookie: parent.cookie },
      ),
      403,
      problemTypes.forbidden,
    );
    await addMember(parent, { username: "kid", displayName: "Kid", role: "child" });
  });

  it("lets an admin add a Parent and a Child, who each set a password through a day's link", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    for (const role of ["parent", "child"] as const) {
      const username = `new-${role}`;
      const added = await addMember(admin, { username, displayName: `New ${role}`, role });
      expect(added.url).toMatch(new RegExp(`^${family.origin}/setup#[A-Za-z0-9_-]{43}$`));
      expect(new Date(added.expiresAt).getTime() - family.clock.now().getTime()).toBe(DAY_MS);

      const inspected = await post("/api/v1/setup-links/inspect", { token: added.token });
      expect(inspected.json()).toEqual({
        purpose: "member",
        familyName: null,
        username,
        displayName: `New ${role}`,
        role,
      });

      const setUp = await post(
        "/api/v1/setup",
        { token: added.token, password: MEMBER_PASSWORD },
        { remoteAddress: family.nextAddress() },
      );
      expect(setUp.statusCode, setUp.body).toBe(200);
      expect(setUp.json()).toMatchObject({
        signedIn: true,
        member: { id: added.id, username, role, isAdmin: false },
      });
      const token = sessionTokenOf(setUp) ?? "";
      expect(
        (await get("/api/v1/session", { cookie: sessionCookieHeader(token) })).json(),
      ).toMatchObject({
        signedIn: true,
        member: { id: added.id },
      });
      expect((await signIn(username, MEMBER_PASSWORD)).statusCode).toBe(200);
      expectProblem(
        await post("/api/v1/setup", { token: added.token, password: MEMBER_PASSWORD }),
        400,
        problemTypes.setupLinkInvalid,
      );
    }
  });

  it("ignores a username and display name sent with a member's set-up", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const added = await addMember(admin, { username: "kid", displayName: "Kid", role: "child" });
    const response = await post("/api/v1/setup", {
      token: added.token,
      username: "boss",
      displayName: "Boss",
      password: MEMBER_PASSWORD,
    });
    expect(response.json()).toMatchObject({
      member: { username: "kid", displayName: "Kid", isAdmin: false },
    });
  });

  it("expires a member's set-up link after 24 hours", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const added = await addMember(admin, { username: "kid", displayName: "Kid", role: "child" });
    family.clock.advance({ ms: DAY_MS - 1 });
    expect((await post("/api/v1/setup-links/inspect", { token: added.token })).statusCode).toBe(
      200,
    );
    family.clock.advance({ ms: 1 });
    expectProblem(
      await post("/api/v1/setup", { token: added.token, password: MEMBER_PASSWORD }),
      400,
      problemTypes.setupLinkInvalid,
    );
  });

  it("refuses a password the rules don't allow at a member's set-up", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const added = await addMember(admin, { username: "kid", displayName: "Kid", role: "child" });
    const response = await post("/api/v1/setup", { token: added.token, password: "too short" });
    expectProblem(response, 422, problemTypes.passwordRejected);
    expect(response.json()).toMatchObject({ reasons: ["too-short"] });
  });

  it("refuses a username in use, whatever its case", async () => {
    const admin = await family.makeSignedInMember({
      role: "parent",
      isAdmin: true,
      username: "ola",
    });
    expectProblem(
      await post(
        "/api/v1/members",
        { username: "OLA", displayName: "Another Ola", role: "child" },
        { cookie: admin.cookie },
      ),
      409,
      problemTypes.usernameTaken,
    );
  });

  it("refuses a username the rules don't allow", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    for (const username of ["ab", "has space", "x".repeat(33)]) {
      expectProblem(
        await post(
          "/api/v1/members",
          { username, displayName: "Kid", role: "child" },
          { cookie: admin.cookie },
        ),
        400,
        problemTypes.validationFailed,
      );
    }
  });
});

describe("a recent sign-in", () => {
  it("is needed to add a member more than 10 minutes after signing in", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    family.clock.advance({ minutes: 10 });
    expectProblem(
      await post(
        "/api/v1/members",
        { username: "kid", displayName: "Kid", role: "child" },
        { cookie: admin.cookie },
      ),
      403,
      problemTypes.recentSignInRequired,
    );
  });

  it("comes back by confirming the password, under a new session token", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true, recent: false });
    const details = { username: "kid", displayName: "Kid", role: "child" };
    expectProblem(
      await post("/api/v1/members", details, { cookie: admin.cookie }),
      403,
      problemTypes.recentSignInRequired,
    );
    const sessionId = sessionIdOf(admin.token);

    const confirmed = await post(
      "/api/v1/session/confirm",
      { password: MEMBER_PASSWORD },
      { cookie: admin.cookie },
    );
    expect(confirmed.statusCode, confirmed.body).toBe(200);
    expect(confirmed.json()).toMatchObject({
      signedIn: true,
      member: { id: admin.member.id },
      recentSignInUntil: new Date(family.clock.now().getTime() + 10 * 60 * 1000).toISOString(),
    });
    const token = sessionTokenOf(confirmed);
    expect(token).toBeDefined();
    expect(token).not.toBe(admin.token);
    const cookie = sessionCookieHeader(token ?? "");
    // The same session, now under the new token only.
    expect(sessionIdOf(token ?? "")).toBe(sessionId);
    expect((await get("/api/v1/session", { cookie: admin.cookie })).json()).toMatchObject({
      signedIn: false,
    });

    expect((await post("/api/v1/members", details, { cookie })).statusCode).toBe(201);
  });

  it("isn't confirmed by a wrong password", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true, recent: false });
    const response = await post(
      "/api/v1/session/confirm",
      { password: "not the right password" },
      { cookie: admin.cookie },
    );
    expectProblem(response, 401, problemTypes.signInFailed);
    expect(response.headers["set-cookie"]).toBeUndefined();
    // Still signed in, still not recently.
    expectProblem(
      await post(
        "/api/v1/members",
        { username: "kid", displayName: "Kid", role: "child" },
        { cookie: admin.cookie },
      ),
      403,
      problemTypes.recentSignInRequired,
    );
  });

  it("can't be confirmed signed out", async () => {
    expectProblem(
      await post("/api/v1/session/confirm", { password: MEMBER_PASSWORD }),
      401,
      problemTypes.signInRequired,
    );
  });
});

describe("DELETE /api/v1/session (sign-out)", () => {
  it("ends the session, clears the cookie and tells who holds something open for it", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ended: string[] = [];
    family.sessionEnded.onSessionEnded((id) => ended.push(id));
    const sessionId = sessionIdOf(admin.token);
    expect(sessionId).toBeDefined();

    const response = await send("DELETE", "/api/v1/session", undefined, { cookie: admin.cookie });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      signedIn: false,
      needsSetup: false,
      secondFactorPending: null,
    });
    const cleared = response.cookies.find((cookie) => cookie.name === SESSION_COOKIE);
    expect(cleared).toMatchObject({ value: "", maxAge: 0, path: "/", secure: true });

    expect(ended).toEqual([sessionId]);
    expect(sessionRows()).toEqual([]);
    expectProblem(
      await get("/api/v1/members", { cookie: admin.cookie }),
      401,
      problemTypes.signInRequired,
    );
  });

  it("answers signed out without a session too", async () => {
    const response = await send("DELETE", "/api/v1/session");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      signedIn: false,
      needsSetup: true,
      secondFactorPending: null,
    });
  });
});

describe("requests from other sites", () => {
  const credentials = { username: "ola", password: MEMBER_PASSWORD };
  beforeEach(async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true, username: "ola" });
  });

  it("refuses a POST with another site's Origin", async () => {
    expectProblem(
      await post("/api/v1/session", credentials, {
        headers: { origin: "https://evil.example" },
      }),
      403,
      problemTypes.forbidden,
    );
  });

  it("refuses a POST or DELETE without the x-nha-request header", async () => {
    const withoutHeader = { origin: apiHeaders.origin };
    for (const method of ["POST", "DELETE"] as const) {
      const response = await family.app.inject({
        method,
        url: "/api/v1/session",
        headers: withoutHeader,
        ...(method === "POST" ? { payload: credentials } : {}),
      });
      expectProblem(response, 403, problemTypes.forbidden);
    }
  });

  it("allows Sec-Fetch-Site: same-origin without an Origin, with the header", async () => {
    const response = await family.app.inject({
      method: "POST",
      url: "/api/v1/session",
      headers: { "sec-fetch-site": "same-origin", "x-nha-request": "1" },
      payload: credentials,
    });
    expect(response.statusCode, response.body).toBe(200);
  });

  it("allows a GET without either", async () => {
    expect((await family.app.inject({ method: "GET", url: "/api/v1/session" })).statusCode).toBe(
      200,
    );
  });
});

describe("the accounts tables", () => {
  const tables = ["members", "sessions", "setup_links"];

  it("give every row a family", () => {
    for (const table of tables) {
      const columns = family.database.sqlite
        .prepare<[], { name: string; notnull: number }>(`PRAGMA table_info(${table})`)
        .all();
      expect(
        columns.find((column) => column.name === "family_id"),
        table,
      ).toMatchObject({
        notnull: 1,
      });
    }
  });

  it("start every index but the unique ones with family_id", () => {
    const firstColumns: Record<string, string> = {};
    for (const table of tables) {
      const indexes = family.database.sqlite
        .prepare<[], { name: string; unique: number; origin: string }>(
          `PRAGMA index_list(${table})`,
        )
        .all()
        // Those of a CREATE INDEX, not the primary keys'.
        .filter((index) => index.origin === "c");
      for (const index of indexes) {
        const first = family.database.sqlite
          .prepare<[], { name: string }>(`PRAGMA index_info(${index.name})`)
          .all()[0];
        firstColumns[index.name] = `${index.unique === 1 ? "unique " : ""}${first?.name ?? ""}`;
      }
    }
    // A username, an email, a WebAuthn user handle and a token are unique across the instance,
    // and found before the family is known.
    expect(firstColumns).toEqual({
      members_username_unique: "unique username",
      members_email_unique: "unique email",
      members_webauthn_user_id_unique: "unique webauthn_user_id",
      members_family_idx: "family_id",
      sessions_token_hash_unique: "unique token_hash",
      sessions_family_member_idx: "family_id",
      setup_links_token_hash_unique: "unique token_hash",
      setup_links_family_purpose_idx: "family_id",
    });
  });
});

describe("FakeClock", () => {
  it("stands still until moved", () => {
    const clock = new FakeClock("2026-01-01T00:00:00.000Z");
    clock.advance({ days: 1, minutes: 1, ms: 1 });
    expect(clock.now().toISOString()).toBe("2026-01-02T00:01:00.001Z");
  });
});

const now = (): string => family.clock.now().toISOString();

describe("the audit log of accounts", () => {
  const userAgent = TEST_USER_AGENT;
  const fromClient = (remoteAddress: string, cookie?: string): Call => ({
    remoteAddress,
    headers: { "user-agent": userAgent },
    ...(cookie === undefined ? {} : { cookie }),
  });

  it("records a sign-in with who, whom, the outcome, the time, the address and the user agent", async () => {
    const parent = await family.makeSignedInMember({ role: "parent", username: "ola" });
    family.clock.advance({ minutes: 3 });
    const response = await post(
      "/api/v1/session",
      { username: "ola", password: MEMBER_PASSWORD },
      fromClient("203.0.113.5"),
    );
    expect(response.statusCode).toBe(200);
    expect(lastAuditEntry(family)).toEqual({
      id: expect.any(String),
      type: "sign-in.succeeded",
      details: { sessionId: sessionIdOf(sessionTokenOf(response) ?? ""), sharedDevice: false },
      at: now(),
      actor: { kind: "member", memberId: parent.member.id },
      targetMemberId: parent.member.id,
      outcome: "succeeded",
      ip: "203.0.113.5",
      userAgent,
    });
  });

  it("records a failed sign-in for a known username with its member, and for an unknown one with none", async () => {
    const admin = await family.makeSignedInMember({
      role: "parent",
      isAdmin: true,
      username: "ola",
    });
    const wrong = await post(
      "/api/v1/session",
      { username: "OLA", password: "not the right password" },
      fromClient("203.0.113.6"),
    );
    expectProblem(wrong, 401, problemTypes.signInFailed);
    expect(lastAuditEntry(family)).toEqual({
      id: expect.any(String),
      type: "sign-in.failed",
      details: {},
      at: now(),
      actor: { kind: "anonymous", memberId: null },
      targetMemberId: admin.member.id,
      outcome: "failed",
      ip: "203.0.113.6",
      userAgent,
    });

    const unknown = await post(
      "/api/v1/session",
      { username: "nobody-here", password: MEMBER_PASSWORD },
      fromClient("203.0.113.7"),
    );
    expectProblem(unknown, 401, problemTypes.signInFailed);
    expect(lastAuditEntry(family)).toEqual({
      id: expect.any(String),
      type: "sign-in.failed",
      details: {},
      at: now(),
      actor: { kind: "anonymous", memberId: null },
      targetMemberId: null,
      outcome: "failed",
      ip: "203.0.113.7",
      userAgent,
    });
  });

  it("records a confirmed sign-in, and a failed confirmation", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true, recent: false });
    const failed = await post(
      "/api/v1/session/confirm",
      { password: "not the right password" },
      fromClient("203.0.113.8", admin.cookie),
    );
    expectProblem(failed, 401, problemTypes.signInFailed);
    const expected = {
      id: expect.any(String),
      type: "sign-in.confirmed",
      details: {},
      at: now(),
      actor: { kind: "member", memberId: admin.member.id },
      targetMemberId: admin.member.id,
      ip: "203.0.113.8",
      userAgent,
    };
    expect(lastAuditEntry(family)).toEqual({ ...expected, outcome: "failed" });

    const confirmed = await post(
      "/api/v1/session/confirm",
      { password: MEMBER_PASSWORD },
      fromClient("203.0.113.8", admin.cookie),
    );
    expect(confirmed.statusCode, confirmed.body).toBe(200);
    expect(lastAuditEntry(family)).toEqual({ ...expected, outcome: "succeeded" });
    expect(auditEntries(family, "sign-in.confirmed")).toHaveLength(2);
  });

  it("records a sign-out, and none for a caller with no session", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const response = await send(
      "DELETE",
      "/api/v1/session",
      undefined,
      fromClient("203.0.113.9", admin.cookie),
    );
    expect(response.statusCode).toBe(200);
    expect(lastAuditEntry(family)).toEqual({
      id: expect.any(String),
      type: "sign-out",
      details: {},
      at: now(),
      actor: { kind: "member", memberId: admin.member.id },
      targetMemberId: admin.member.id,
      outcome: "succeeded",
      ip: "203.0.113.9",
      userAgent,
    });

    await send("DELETE", "/api/v1/session", undefined, fromClient("203.0.113.9"));
    expect(auditEntries(family, "sign-out")).toHaveLength(1);
  });

  it("records a member's set-up link issued and used, never its URL", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const response = await post(
      "/api/v1/members",
      { username: "kid", displayName: "Kid", role: "child" },
      fromClient("203.0.113.10", admin.cookie),
    );
    expect(response.statusCode, response.body).toBe(201);
    const added = response.json<{
      member: { id: string };
      setupLink: { url: string; expiresAt: string };
    }>();
    expect(
      auditEntries(family)
        .slice(-2)
        .map((entry) => entry.type),
    ).toEqual(["member.added", "setup-link.issued"]);
    expect(lastAuditEntry(family, "member.added")).toEqual({
      id: expect.any(String),
      type: "member.added",
      details: { role: "child" },
      at: now(),
      actor: { kind: "member", memberId: admin.member.id },
      targetMemberId: added.member.id,
      outcome: "succeeded",
      ip: "203.0.113.10",
      userAgent,
    });
    expect(lastAuditEntry(family)).toEqual({
      id: expect.any(String),
      type: "setup-link.issued",
      details: { purpose: "member", reason: "added", expiresAt: added.setupLink.expiresAt },
      at: now(),
      actor: { kind: "member", memberId: admin.member.id },
      targetMemberId: added.member.id,
      outcome: "succeeded",
      ip: "203.0.113.10",
      userAgent,
    });

    family.clock.advance({ minutes: 5 });
    const setUp = await post(
      "/api/v1/setup",
      { token: setupTokenOf(added.setupLink.url), password: MEMBER_PASSWORD },
      fromClient("203.0.113.11"),
    );
    expect(setUp.statusCode, setUp.body).toBe(200);
    expect(lastAuditEntry(family)).toEqual({
      id: expect.any(String),
      type: "setup-link.used",
      details: { purpose: "member" },
      at: now(),
      actor: { kind: "member", memberId: added.member.id },
      targetMemberId: added.member.id,
      outcome: "succeeded",
      ip: "203.0.113.11",
      userAgent,
    });
  });

  it("records the first admin's set-up link issued by the server command, then used", async () => {
    const link = family.issueFirstAdminSetupLink();
    const token = setupTokenOf(link.url);
    const response = await post(
      "/api/v1/setup",
      {
        token,
        username: "ola",
        displayName: "Ola",
        timeZone: "UTC",
        password: MEMBER_PASSWORD,
        secondFactor: await adminSecondFactor(token),
      },
      fromClient("203.0.113.12"),
    );
    expect(response.statusCode, response.body).toBe(200);
    const { member } = response.json<{ member: { id: string } }>();
    const byMember = {
      at: now(),
      actor: { kind: "member", memberId: member.id },
      targetMemberId: member.id,
      outcome: "succeeded",
      ip: "203.0.113.12",
      userAgent,
    };
    expect(auditEntries(family)).toEqual([
      {
        id: expect.any(String),
        type: "setup-link.issued",
        details: {
          purpose: "first-admin",
          reason: "first-admin",
          expiresAt: link.expiresAt.toISOString(),
        },
        at: now(),
        actor: { kind: "server-command", memberId: null },
        targetMemberId: null,
        outcome: "succeeded",
        ip: null,
        userAgent: null,
      },
      {
        id: expect.any(String),
        type: "second-factor.added",
        details: { secondFactorId: expect.any(String), kind: "totp" },
        ...byMember,
      },
      {
        id: expect.any(String),
        type: "recovery-codes.generated",
        details: { reason: "first-second-factor" },
        ...byMember,
      },
      {
        id: expect.any(String),
        type: "setup-link.used",
        details: { purpose: "first-admin" },
        ...byMember,
      },
    ]);
  });

  it("records no user agent when the client sends none", async () => {
    await family.makeSignedInMember({ role: "parent", username: "ola" });
    await post(
      "/api/v1/session",
      { username: "ola", password: MEMBER_PASSWORD },
      { remoteAddress: "203.0.113.13", headers: { "user-agent": "" } },
    );
    expect(lastAuditEntry(family)).toMatchObject({ type: "sign-in.succeeded", userAgent: null });
  });

  it("keeps no password, session token, set-up link, second-factor secret or code, or unknown username typed in any row", async () => {
    const wrongPassword = "Wr0ng-and-secret-passw0rd";
    const unknownUsername = "typed-nobody-zq";
    const unknownPassword = "an0ther-secret-guess";

    const firstLink = family.issueFirstAdminSetupLink().url;
    const firstToken = setupTokenOf(firstLink);
    const enrolment = await startSetupTotp(family, firstToken, family.nextAddress());
    const setupCode = setupSecondFactor(enrolment, family.clock);
    const setUp = await post("/api/v1/setup", {
      token: firstToken,
      username: "ola",
      displayName: "Ola",
      timeZone: "Europe/Warsaw",
      password: MEMBER_PASSWORD,
      secondFactor: setupCode,
    });
    expect(setUp.statusCode, setUp.body).toBe(200);
    const { recoveryCodes } = setUp.json<{ recoveryCodes: string[] }>();
    const adminToken = sessionTokenOf(setUp) ?? "";
    const adminCookie = sessionCookieHeader(adminToken);

    const added = await post(
      "/api/v1/members",
      { username: "kid", displayName: "Kid", role: "child" },
      { cookie: adminCookie },
    );
    expect(added.statusCode, added.body).toBe(201);
    const memberLink = added.json<{ setupLink: { url: string } }>().setupLink.url;
    const memberToken = setupTokenOf(memberLink);
    const kidSetUp = await post("/api/v1/setup", { token: memberToken, password: MEMBER_PASSWORD });
    expect(kidSetUp.statusCode, kidSetUp.body).toBe(200);
    const kidToken = sessionTokenOf(kidSetUp) ?? "";

    expectProblem(await signIn("ola", wrongPassword), 401, problemTypes.signInFailed);
    expectProblem(await signIn(unknownUsername, unknownPassword), 401, problemTypes.signInFailed);
    const challengeToken = challengeTokenOf(await signIn("ola", MEMBER_PASSWORD)) ?? "";
    const challenge = { cookie: challengeCookieHeader(challengeToken) };
    const wrongCode = setupCode.code === "000000" ? "111111" : "000000";
    expectProblem(
      await post("/api/v1/session/second-factor", { method: "totp", code: wrongCode }, challenge),
      401,
      problemTypes.secondFactorFailed,
    );
    family.clock.advance({ ms: 30_000 });
    const signInCode = currentTotpCode(enrolment.setupKey, family.clock);
    const signedIn = await post(
      "/api/v1/session/second-factor",
      { method: "totp", code: signInCode },
      challenge,
    );
    expect(signedIn.statusCode, signedIn.body).toBe(200);
    const newToken = sessionTokenOf(signedIn) ?? "";
    const confirmed = await post(
      "/api/v1/session/confirm",
      { password: wrongPassword },
      { cookie: sessionCookieHeader(newToken) },
    );
    expectProblem(confirmed, 401, problemTypes.signInFailed);
    await send("DELETE", "/api/v1/session", undefined, { cookie: sessionCookieHeader(newToken) });

    const rows = auditRows(family);
    expect(new Set(rows.map((row) => row["type"]))).toEqual(
      new Set([
        "member.added",
        "setup-link.used",
        "setup-link.issued",
        "sign-in.failed",
        "sign-in.second-factor-failed",
        "sign-in.succeeded",
        "sign-in.confirmed",
        "sign-out",
        "second-factor.added",
        "recovery-codes.generated",
      ]),
    );
    const secrets = [
      enrolment.setupKey,
      enrolment.enrolmentToken,
      setupCode.code,
      signInCode,
      wrongCode,
      challengeToken,
      ...recoveryCodes,
      MEMBER_PASSWORD,
      wrongPassword,
      unknownPassword,
      unknownUsername,
      adminToken,
      kidToken,
      newToken,
      firstLink,
      firstToken,
      memberLink,
      memberToken,
    ];
    for (const secret of secrets) expect(secret.length).toBeGreaterThan(0);
    for (const row of rows) {
      for (const [column, value] of Object.entries(row)) {
        const text = Buffer.isBuffer(value) ? value.toString("utf8") : String(value);
        for (const secret of secrets) {
          expect(text, `${column} of a ${String(row["type"])} row`).not.toContain(secret);
        }
      }
    }
  });
});

describe("the per-account sign-in limits", () => {
  it("delays a sixth try after 5 failures for one username from one address, recorded once a window", async () => {
    const admin = await family.makeSignedInMember({
      role: "parent",
      isAdmin: true,
      username: "ola",
    });
    const remoteAddress = "203.0.113.40";
    for (let i = 0; i < 5; i += 1) {
      expectProblem(
        await signIn("ola", "wrong password!", remoteAddress),
        401,
        problemTypes.signInFailed,
      );
    }
    const delayed = await signIn("ola", MEMBER_PASSWORD, remoteAddress);
    expectProblem(delayed, 429, problemTypes.rateLimited);
    expect(delayed.headers["retry-after"]).toBe("1");
    // Refused before its password check: no failure recorded for it.
    expect(auditEntries(family, "sign-in.failed")).toHaveLength(5);
    expectProblem(
      await signIn("ola", MEMBER_PASSWORD, remoteAddress),
      429,
      problemTypes.rateLimited,
    );
    expect(auditEntries(family, "sign-in.rate-limited")).toEqual([
      {
        id: expect.any(String),
        type: "sign-in.rate-limited",
        details: { limit: "account-and-address", retryAfterSeconds: 1 },
        at: family.clock.now().toISOString(),
        actor: { kind: "anonymous", memberId: null },
        targetMemberId: admin.member.id,
        outcome: "refused",
        ip: remoteAddress,
        userAgent: "lightMyRequest",
      },
    ]);
    // Another address isn't delayed.
    expect((await signIn("ola", "wrong password!", "203.0.113.41")).statusCode).toBe(401);

    family.clock.advance({ ms: 1000 });
    expectProblem(
      await signIn("ola", "wrong password!", remoteAddress),
      401,
      problemTypes.signInFailed,
    );
    // Each further failure doubles the wait, a new window recorded again.
    const doubled = await signIn("ola", MEMBER_PASSWORD, remoteAddress);
    expectProblem(doubled, 429, problemTypes.rateLimited);
    expect(doubled.headers["retry-after"]).toBe("2");
    expect(auditEntries(family, "sign-in.rate-limited")).toHaveLength(2);

    family.clock.advance({ ms: 2000 });
    expect((await signIn("ola", MEMBER_PASSWORD, remoteAddress)).statusCode).toBe(200);
  });

  it("delays an unknown username the same way", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const remoteAddress = "203.0.113.42";
    for (let i = 0; i < 5; i += 1) {
      expectProblem(
        await signIn("ghost", "wrong password!", remoteAddress),
        401,
        problemTypes.signInFailed,
      );
    }
    const delayed = await signIn("ghost", "wrong password!", remoteAddress);
    expectProblem(delayed, 429, problemTypes.rateLimited);
    expect(delayed.headers["retry-after"]).toBe("1");
    expect(lastAuditEntry(family, "sign-in.rate-limited")).toMatchObject({
      details: { limit: "account-and-address" },
      targetMemberId: null,
    });
  });

  it("locks an account for 15 minutes after 20 failures from any addresses", async () => {
    const admin = await family.makeSignedInMember({
      role: "parent",
      isAdmin: true,
      username: "ola",
    });
    for (let i = 0; i < 20; i += 1) {
      expectProblem(await signIn("ola", "wrong password!"), 401, problemTypes.signInFailed);
    }
    const lockedAt = family.clock.now();
    expect(auditEntries(family, "sign-in.account-locked")).toEqual([
      {
        id: expect.any(String),
        type: "sign-in.account-locked",
        details: { lockedUntil: new Date(lockedAt.getTime() + 15 * 60 * 1000).toISOString() },
        at: lockedAt.toISOString(),
        actor: { kind: "anonymous", memberId: null },
        targetMemberId: admin.member.id,
        outcome: "refused",
        ip: expect.any(String),
        userAgent: "lightMyRequest",
      },
    ]);

    // Even the right password, from a new address.
    const locked = await signIn("ola", MEMBER_PASSWORD);
    expectProblem(locked, 429, problemTypes.rateLimited);
    expect(locked.headers["retry-after"]).toBe("900");
    expectProblem(await signIn("ola", MEMBER_PASSWORD), 429, problemTypes.rateLimited);
    // The lock was recorded when it began, not on each refusal.
    expect(auditEntries(family, "sign-in.rate-limited")).toEqual([]);
    expect(auditEntries(family, "sign-in.account-locked")).toHaveLength(1);
    // Another account isn't locked.
    expect((await signIn("founder-other", "x".repeat(12))).statusCode).toBe(401);

    family.clock.advance({ minutes: 15 });
    expect((await signIn("ola", MEMBER_PASSWORD)).statusCode).toBe(200);
  });

  it("locks an unknown username the same way", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true, username: "ola" });
    for (let i = 0; i < 20; i += 1) {
      expectProblem(await signIn("Ghost", "wrong password!"), 401, problemTypes.signInFailed);
    }
    expect(lastAuditEntry(family, "sign-in.account-locked")).toMatchObject({
      targetMemberId: null,
      outcome: "refused",
    });
    const unknownLocked = await signIn("ghost", "wrong password!");
    expectProblem(unknownLocked, 429, problemTypes.rateLimited);
    expect(unknownLocked.headers["retry-after"]).toBe("900");

    for (let i = 0; i < 20; i += 1) await signIn("ola", "wrong password!");
    const knownLocked = await signIn("ola", MEMBER_PASSWORD);
    // Nothing tells a locked unknown username from a locked member.
    expect(knownLocked.statusCode).toBe(unknownLocked.statusCode);
    expect(knownLocked.headers["retry-after"]).toBe(unknownLocked.headers["retry-after"]);
    expect(knownLocked.body).toBe(unknownLocked.body);
  });

  it("records an address's limit once a window", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true, username: "ola" });
    const remoteAddress = "203.0.113.43";
    for (let i = 0; i < 30; i += 1)
      await signIn(`sprayed${String(i)}`, "wrong password!", remoteAddress);
    for (let i = 0; i < 3; i += 1) {
      expectProblem(
        await signIn("ola", MEMBER_PASSWORD, remoteAddress),
        429,
        problemTypes.rateLimited,
      );
    }
    expect(auditEntries(family, "sign-in.rate-limited")).toEqual([
      expect.objectContaining({
        details: { limit: "address", retryAfterSeconds: 60 },
        ip: remoteAddress,
        outcome: "refused",
      }),
    ]);
  });
});
