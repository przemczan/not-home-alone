import {
  problemMediaType,
  problemTypes,
  type AuditEventType,
  type ProblemType,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  auditEntries,
  auditRows,
  lastAuditEntry,
  TEST_USER_AGENT,
} from "../../../../../test/support/audit.ts";
import {
  makeFamily,
  MEMBER_PASSWORD,
  sessionCookieHeader,
  sessionTokenOf,
  setupTokenOf,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";

const ONE_TIME_PASSWORD = "one-time pass phrase 4 kid";
const NEW_PASSWORD = "my very own new pass phrase";

let family: Family;

beforeEach(async () => {
  family = await makeFamily();
});
afterEach(async () => {
  await family.close();
});

function get(url: string, cookie?: string): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method: "GET",
    url,
    headers: cookie === undefined ? {} : { cookie },
  });
}

function send(
  method: "POST" | "PUT" | "DELETE",
  url: string,
  options: { readonly cookie?: string; readonly payload?: object } = {},
): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method,
    url,
    headers: {
      ...apiHeaders,
      "user-agent": TEST_USER_AGENT,
      ...(options.cookie === undefined ? {} : { cookie: options.cookie }),
    },
    remoteAddress: family.nextAddress(),
    ...(options.payload === undefined ? {} : { payload: options.payload }),
  });
}

function expectProblem(response: LightMyRequestResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json()).toMatchObject({ type, status });
}

function signIn(username: string, password: string): Promise<LightMyRequestResponse> {
  return send("POST", "/api/v1/session", { payload: { username, password } });
}

/** Signs `username` in once more, on another device; answers the session's cookie. */
async function signInAgain(username: string, password = MEMBER_PASSWORD): Promise<string> {
  const response = await signIn(username, password);
  expect(response.statusCode, response.body).toBe(200);
  return sessionCookieHeader(sessionTokenOf(response) ?? "");
}

async function signedIn(cookie: string): Promise<boolean> {
  return (await get("/api/v1/session", cookie)).json<{ signedIn: boolean }>().signedIn;
}

/** The ids of a member's rows in the sessions table. */
function sessionIdsOf(memberId: string): string[] {
  return family.database.sqlite
    .prepare<[string], { id: string }>("SELECT id FROM sessions WHERE member_id = ?")
    .all(memberId)
    .map((row) => row.id);
}

/** Every session that ends from now on, as the live-updates hook hears of it. */
function endedSessions(): string[] {
  const ended: string[] = [];
  family.sessionEnded.onSessionEnded((id) => ended.push(id));
  return ended;
}

const managementTypes: readonly AuditEventType[] = [
  "setup-link.issued",
  "password.one-time-set",
  "member.admin-marked",
  "member.admin-unmarked",
  "member.disabled",
  "member.enabled",
  "member.sessions-ended",
  "invitation.created",
  "invitation.revoked",
];

function managementEntries(): unknown[] {
  return managementTypes.flatMap((type) => auditEntries(family, type));
}

/** Every route that manages another member, as `actor` calls it on `targetId`. */
function memberRoutes(targetId: string) {
  return [
    { method: "POST", url: `/api/v1/members/${targetId}/setup-link` },
    {
      method: "POST",
      url: `/api/v1/members/${targetId}/one-time-password`,
      payload: { password: ONE_TIME_PASSWORD },
    },
    { method: "PUT", url: `/api/v1/members/${targetId}/admin`, payload: { isAdmin: true } },
    { method: "PUT", url: `/api/v1/members/${targetId}/admin`, payload: { isAdmin: false } },
    { method: "PUT", url: `/api/v1/members/${targetId}/disabled`, payload: { disabled: true } },
    { method: "PUT", url: `/api/v1/members/${targetId}/disabled`, payload: { disabled: false } },
    { method: "DELETE", url: `/api/v1/members/${targetId}/sessions` },
  ] as const;
}

const invitationRoutes = [
  { method: "POST", url: "/api/v1/invitations", payload: { role: "child" } },
  { method: "DELETE", url: `/api/v1/invitations/${crypto.randomUUID()}` },
] as const;

type RouteCall = {
  readonly method: "POST" | "PUT" | "DELETE";
  readonly url: string;
  readonly payload?: object;
};

function call(route: RouteCall, cookie: string): Promise<LightMyRequestResponse> {
  return send(route.method, route.url, {
    cookie,
    ...(route.payload === undefined ? {} : { payload: route.payload }),
  });
}

describe("who may manage a member", () => {
  it("refuses a Child on every management route, changing nothing", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    const otherChild = await family.makeSignedInMember({ role: "child" });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const before = managementEntries();

    for (const target of [otherChild, parent]) {
      for (const route of memberRoutes(target.member.id)) {
        expectProblem(await call(route, child.cookie), 403, problemTypes.forbidden);
      }
    }
    for (const route of invitationRoutes) {
      expectProblem(await call(route, child.cookie), 403, problemTypes.forbidden);
    }
    expectProblem(await get("/api/v1/invitations", child.cookie), 403, problemTypes.forbidden);
    expect(managementEntries()).toEqual(before);
    expect(await signedIn(otherChild.cookie)).toBe(true);
    expect(await signedIn(parent.cookie)).toBe(true);
  });

  it("refuses a Parent who isn't an admin acting on another Parent or an admin, and on invitations", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const otherParent = await family.makeSignedInMember({ role: "parent" });
    const before = managementEntries();

    for (const target of [otherParent, admin]) {
      for (const route of memberRoutes(target.member.id)) {
        expectProblem(await call(route, parent.cookie), 403, problemTypes.forbidden);
      }
    }
    for (const route of invitationRoutes) {
      expectProblem(await call(route, parent.cookie), 403, problemTypes.forbidden);
    }
    expectProblem(await get("/api/v1/invitations", parent.cookie), 403, problemTypes.forbidden);
    expect(managementEntries()).toEqual(before);
    expect(await signedIn(otherParent.cookie)).toBe(true);
    expect(await signedIn(admin.cookie)).toBe(true);
  });

  it("lets a Parent who isn't an admin manage a Child, but never mark one admin", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const id = child.member.id;

    const link = await send("POST", `/api/v1/members/${id}/setup-link`, { cookie: parent.cookie });
    expect(link.statusCode, link.body).toBe(201);
    const ended = await send("DELETE", `/api/v1/members/${id}/sessions`, { cookie: parent.cookie });
    expect(ended.statusCode, ended.body).toBe(200);
    const disabled = await send("PUT", `/api/v1/members/${id}/disabled`, {
      cookie: parent.cookie,
      payload: { disabled: true },
    });
    expect(disabled.statusCode, disabled.body).toBe(200);
    const otp = await send("POST", `/api/v1/members/${id}/one-time-password`, {
      cookie: parent.cookie,
      payload: { password: ONE_TIME_PASSWORD },
    });
    expect(otp.statusCode, otp.body).toBe(204);
    expectProblem(
      await send("PUT", `/api/v1/members/${id}/admin`, {
        cookie: parent.cookie,
        payload: { isAdmin: true },
      }),
      403,
      problemTypes.forbidden,
    );
  });

  it("refuses an admin managing themselves through these routes", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    for (const route of memberRoutes(admin.member.id)) {
      if (route.url.endsWith("/admin")) continue;
      expectProblem(await call(route, admin.cookie), 403, problemTypes.forbidden);
    }
    expect(await signedIn(admin.cookie)).toBe(true);
  });

  it("answers 404 for a member the family doesn't have", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    for (const route of memberRoutes(crypto.randomUUID())) {
      expectProblem(await call(route, admin.cookie), 404, problemTypes.notFound);
    }
  });

  it("needs a recent sign-in on every management route, changing nothing", async () => {
    const admin = await family.makeSignedInMember({
      role: "parent",
      isAdmin: true,
      recent: false,
    });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const before = managementEntries();

    for (const target of [parent, child]) {
      for (const route of memberRoutes(target.member.id)) {
        expectProblem(await call(route, admin.cookie), 403, problemTypes.recentSignInRequired);
      }
    }
    for (const route of invitationRoutes) {
      expectProblem(await call(route, admin.cookie), 403, problemTypes.recentSignInRequired);
    }
    // Listing changes nothing, so it needs no recent sign-in.
    expect((await get("/api/v1/invitations", admin.cookie)).statusCode).toBe(200);
    expect(managementEntries()).toEqual(before);
  });

  it("needs a sign-in", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    for (const route of [...memberRoutes(admin.member.id), ...invitationRoutes]) {
      expectProblem(
        await send(route.method, route.url, "payload" in route ? { payload: route.payload } : {}),
        401,
        problemTypes.signInRequired,
      );
    }
  });
});

describe("POST /api/v1/members/:memberId/setup-link", () => {
  it("issues a new 24-hour link, so the older one stops working, recorded as a reset", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const added = await send("POST", "/api/v1/members", {
      cookie: admin.cookie,
      payload: { username: "kid", displayName: "Kid", role: "child" },
    });
    const { member, setupLink } = added.json<{
      member: { id: string };
      setupLink: { url: string };
    }>();

    const response = await send("POST", `/api/v1/members/${member.id}/setup-link`, {
      cookie: admin.cookie,
    });

    expect(response.statusCode, response.body).toBe(201);
    const issued = response.json<{ url: string; expiresAt: string }>();
    expect(new Date(issued.expiresAt).getTime() - family.clock.now().getTime()).toBe(
      24 * 60 * 60 * 1000,
    );
    expectProblem(
      await send("POST", "/api/v1/setup-links/inspect", {
        payload: { token: setupTokenOf(setupLink.url) },
      }),
      400,
      problemTypes.setupLinkInvalid,
    );
    expect(lastAuditEntry(family, "setup-link.issued")).toMatchObject({
      details: { purpose: "member", reason: "reset", expiresAt: issued.expiresAt },
      actor: { kind: "member", memberId: admin.member.id },
      targetMemberId: member.id,
      outcome: "succeeded",
    });
    const setUp = await send("POST", "/api/v1/setup", {
      payload: { token: setupTokenOf(issued.url), password: MEMBER_PASSWORD },
    });
    expect(setUp.statusCode, setUp.body).toBe(200);
  });
});

/** An admin and a Parent named kid, whose password the admin replaced by a one-time one. */
async function withOneTimePassword(): Promise<{
  admin: SignedInTestMember;
  kid: SignedInTestMember;
}> {
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  const kid = await family.makeSignedInMember({ role: "parent", username: "kid" });
  const response = await send("POST", `/api/v1/members/${kid.member.id}/one-time-password`, {
    cookie: admin.cookie,
    payload: { password: ONE_TIME_PASSWORD },
  });
  expect(response.statusCode, response.body).toBe(204);
  return { admin, kid };
}

describe("one-time passwords", () => {
  it("ends every session of the member, and the old password stops working", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const kid = await family.makeSignedInMember({ role: "child", username: "kid" });
    await signInAgain("kid");
    const kidsSessions = sessionIdsOf(kid.member.id);
    expect(kidsSessions).toHaveLength(2);
    const ended = endedSessions();

    const response = await send("POST", `/api/v1/members/${kid.member.id}/one-time-password`, {
      cookie: admin.cookie,
      payload: { password: ONE_TIME_PASSWORD },
    });

    expect(response.statusCode, response.body).toBe(204);
    expect(ended.toSorted()).toEqual(kidsSessions.toSorted());
    expect(await signedIn(kid.cookie)).toBe(false);
    expectProblem(await signIn("kid", MEMBER_PASSWORD), 401, problemTypes.signInFailed);
    expect(lastAuditEntry(family, "password.one-time-set")).toMatchObject({
      details: { sessionsEnded: 2 },
      actor: { kind: "member", memberId: admin.member.id },
      targetMemberId: kid.member.id,
      outcome: "succeeded",
    });
  });

  it("refuses a one-time password the password rules refuse", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const kid = await family.makeSignedInMember({ role: "child" });
    expectProblem(
      await send("POST", `/api/v1/members/${kid.member.id}/one-time-password`, {
        cookie: admin.cookie,
        payload: { password: "short" },
      }),
      422,
      problemTypes.passwordRejected,
    );
    expect(await signedIn(kid.cookie)).toBe(true);
    expect(auditEntries(family, "password.one-time-set")).toEqual([]);
  });

  it("after signing in with it, refuses every signed-in route but the session, sign-out and the replacement", async () => {
    await withOneTimePassword();
    const signedInResponse = await signIn("kid", ONE_TIME_PASSWORD);
    expect(signedInResponse.statusCode, signedInResponse.body).toBe(200);
    expect(signedInResponse.json()).toMatchObject({
      signedIn: true,
      member: { passwordChangeRequired: true },
    });
    const cookie = sessionCookieHeader(sessionTokenOf(signedInResponse) ?? "");

    expect((await get("/api/v1/session", cookie)).json()).toMatchObject({
      signedIn: true,
      member: { username: "kid", passwordChangeRequired: true },
    });
    for (const url of [
      "/api/v1/members",
      "/api/v1/account/sessions",
      "/api/v1/account/sign-ins",
      "/api/v1/invitations",
      "/api/v1/audit-log",
      "/api/v1/modules",
    ]) {
      expectProblem(await get(url, cookie), 403, problemTypes.passwordChangeRequired);
    }
    expectProblem(
      await send("POST", "/api/v1/members", {
        cookie,
        payload: { username: "other", displayName: "Other", role: "child" },
      }),
      403,
      problemTypes.passwordChangeRequired,
    );
    expectProblem(
      await send("POST", "/api/v1/session/confirm", {
        cookie,
        payload: { password: ONE_TIME_PASSWORD },
      }),
      403,
      problemTypes.passwordChangeRequired,
    );
    expectProblem(
      await send("DELETE", "/api/v1/account/sessions", { cookie }),
      403,
      problemTypes.passwordChangeRequired,
    );

    const signedOut = await send("DELETE", "/api/v1/session", { cookie });
    expect(signedOut.statusCode, signedOut.body).toBe(200);
    expect(await signedIn(cookie)).toBe(false);
  });

  it("is replaced by a different password of the member's own, which ends their other sessions", async () => {
    const { kid } = await withOneTimePassword();
    const other = await signInAgain("kid", ONE_TIME_PASSWORD);
    const otherIds = sessionIdsOf(kid.member.id);
    const cookie = await signInAgain("kid", ONE_TIME_PASSWORD);
    const replace = (password: string) =>
      send("POST", "/api/v1/account/one-time-password/replace", { cookie, payload: { password } });

    const unchanged = await replace(ONE_TIME_PASSWORD);
    expectProblem(unchanged, 422, problemTypes.passwordRejected);
    expect(unchanged.json()).toMatchObject({ reasons: ["unchanged"] });
    expectProblem(await replace("short"), 422, problemTypes.passwordRejected);

    const ended = endedSessions();
    const response = await replace(NEW_PASSWORD);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({
      signedIn: true,
      member: { id: kid.member.id, passwordChangeRequired: false },
    });
    expect(ended.toSorted()).toEqual(otherIds.toSorted());
    expect(await signedIn(other)).toBe(false);
    expect((await get("/api/v1/members", cookie)).statusCode).toBe(200);
    expectProblem(await signIn("kid", ONE_TIME_PASSWORD), 401, problemTypes.signInFailed);
    expect((await signIn("kid", NEW_PASSWORD)).statusCode).toBe(200);
    expect(lastAuditEntry(family, "password.changed")).toMatchObject({
      details: { reason: "one-time-password-replaced" },
      actor: { kind: "member", memberId: kid.member.id },
      targetMemberId: kid.member.id,
      outcome: "succeeded",
    });
    // Done once: there is nothing left to replace.
    expectProblem(await replace("yet another pass phrase"), 403, problemTypes.forbidden);
  });

  it("needs no recent sign-in to replace it", async () => {
    await withOneTimePassword();
    const cookie = await signInAgain("kid", ONE_TIME_PASSWORD);
    family.clock.advance({ minutes: 30 });
    const response = await send("POST", "/api/v1/account/one-time-password/replace", {
      cookie,
      payload: { password: NEW_PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
  });

  it("refuses the replacement to a member who has no one-time password", async () => {
    const parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    expectProblem(
      await send("POST", "/api/v1/account/one-time-password/replace", {
        cookie: parent.cookie,
        payload: { password: NEW_PASSWORD },
      }),
      403,
      problemTypes.forbidden,
    );
    expect(auditEntries(family, "password.changed")).toEqual([]);
  });
});

describe("PUT /api/v1/members/:memberId/admin", () => {
  it("marks and unmarks a Parent, each an audit entry", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    const mark = (isAdmin: boolean) =>
      send("PUT", `/api/v1/members/${dad.member.id}/admin`, {
        cookie: admin.cookie,
        payload: { isAdmin },
      });

    const marked = await mark(true);
    expect(marked.statusCode, marked.body).toBe(200);
    expect(marked.json()).toEqual({
      id: dad.member.id,
      username: "dad",
      displayName: dad.member.displayName,
      role: "parent",
      isAdmin: true,
      state: "active",
      colour: "orange",
      customColour: null,
      avatarUrl: null,
      birthday: null,
    });
    expect((await get("/api/v1/session", dad.cookie)).json()).toMatchObject({
      member: { isAdmin: true, secondFactorEnrolmentRequired: true },
    });
    // Marked, but a Parent until they enrol a second factor.
    expectProblem(
      await get("/api/v1/invitations", dad.cookie),
      403,
      problemTypes.secondFactorEnrolmentRequired,
    );
    await family.enrolTotp(dad);
    expect((await get("/api/v1/session", dad.cookie)).json()).toMatchObject({
      member: { isAdmin: true, secondFactorEnrolmentRequired: false },
    });
    expect((await get("/api/v1/invitations", dad.cookie)).statusCode).toBe(200);

    expect((await mark(true)).statusCode).toBe(200);
    const unmarked = await mark(false);
    expect(unmarked.statusCode, unmarked.body).toBe(200);
    expect(unmarked.json()).toMatchObject({ isAdmin: false });

    expect(
      auditEntries(family)
        .filter((entry) => entry.type.startsWith("member.admin-"))
        .map((entry) => [entry.type, entry.actor, entry.targetMemberId, entry.details]),
    ).toEqual([
      ["member.admin-marked", { kind: "member", memberId: admin.member.id }, dad.member.id, {}],
      ["member.admin-unmarked", { kind: "member", memberId: admin.member.id }, dad.member.id, {}],
    ]);
  });

  it("refuses to mark a Child", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    expectProblem(
      await send("PUT", `/api/v1/members/${child.member.id}/admin`, {
        cookie: admin.cookie,
        payload: { isAdmin: true },
      }),
      403,
      problemTypes.forbidden,
    );
  });

  it("refuses to unmark the last admin, who stays one", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const response = await send("PUT", `/api/v1/members/${admin.member.id}/admin`, {
      cookie: admin.cookie,
      payload: { isAdmin: false },
    });
    expectProblem(response, 409, problemTypes.lastAdmin);
    expect((await get("/api/v1/session", admin.cookie)).json()).toMatchObject({
      member: { isAdmin: true },
    });
    expect(auditEntries(family, "member.admin-unmarked")).toEqual([]);
  });

  it("counts only enabled admins: the last enabled one stays, a disabled one may be unmarked", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const other = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const disabled = await send("PUT", `/api/v1/members/${other.member.id}/disabled`, {
      cookie: admin.cookie,
      payload: { disabled: true },
    });
    expect(disabled.statusCode, disabled.body).toBe(200);

    expectProblem(
      await send("PUT", `/api/v1/members/${admin.member.id}/admin`, {
        cookie: admin.cookie,
        payload: { isAdmin: false },
      }),
      409,
      problemTypes.lastAdmin,
    );
    const unmarked = await send("PUT", `/api/v1/members/${other.member.id}/admin`, {
      cookie: admin.cookie,
      payload: { isAdmin: false },
    });
    expect(unmarked.statusCode, unmarked.body).toBe(200);
  });

  it("lets an admin unmark themselves while another admin remains", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const response = await send("PUT", `/api/v1/members/${admin.member.id}/admin`, {
      cookie: admin.cookie,
      payload: { isAdmin: false },
    });
    expect(response.statusCode, response.body).toBe(200);
    expectProblem(await get("/api/v1/invitations", admin.cookie), 403, problemTypes.forbidden);
  });
});

describe("PUT /api/v1/members/:memberId/disabled", () => {
  it("disables a member: every session ends, and their sign-in fails like an unknown username's", async () => {
    const parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const kid = await family.makeSignedInMember({ role: "child", username: "kid" });
    const other = await signInAgain("kid");
    const kidsSessions = sessionIdsOf(kid.member.id);
    const ended = endedSessions();

    const response = await send("PUT", `/api/v1/members/${kid.member.id}/disabled`, {
      cookie: parent.cookie,
      payload: { disabled: true },
    });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({ id: kid.member.id, state: "disabled" });
    expect(ended.toSorted()).toEqual(kidsSessions.toSorted());
    expect(sessionIdsOf(kid.member.id)).toEqual([]);
    expect(await signedIn(kid.cookie)).toBe(false);
    expect(await signedIn(other)).toBe(false);

    const disabledSignIn = await signIn("kid", MEMBER_PASSWORD);
    const unknownSignIn = await signIn("nobody-here", MEMBER_PASSWORD);
    expectProblem(disabledSignIn, 401, problemTypes.signInFailed);
    expect(disabledSignIn.statusCode).toBe(unknownSignIn.statusCode);
    expect(disabledSignIn.json()).toEqual(unknownSignIn.json());
    expect(sessionTokenOf(disabledSignIn)).toBeUndefined();

    const members = (await get("/api/v1/members", parent.cookie)).json<{
      members: { id: string; state: string }[];
    }>().members;
    expect(members.find((member) => member.id === kid.member.id)?.state).toBe("disabled");
    expect(lastAuditEntry(family, "member.disabled")).toMatchObject({
      details: { sessionsEnded: 2 },
      actor: { kind: "member", memberId: parent.member.id },
      targetMemberId: kid.member.id,
      outcome: "succeeded",
    });
  });

  it("enables them again, so they may sign in", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const kid = await family.makeSignedInMember({ role: "child", username: "kid" });
    const disable = (disabled: boolean) =>
      send("PUT", `/api/v1/members/${kid.member.id}/disabled`, {
        cookie: admin.cookie,
        payload: { disabled },
      });
    expect((await disable(true)).statusCode).toBe(200);

    const enabled = await disable(false);

    expect(enabled.statusCode, enabled.body).toBe(200);
    expect(enabled.json()).toMatchObject({ state: "active" });
    expect((await signIn("kid", MEMBER_PASSWORD)).statusCode).toBe(200);
    expect(lastAuditEntry(family, "member.enabled")).toMatchObject({
      details: {},
      actor: { kind: "member", memberId: admin.member.id },
      targetMemberId: kid.member.id,
    });
    // Asking for the state they are in changes nothing.
    expect((await disable(false)).statusCode).toBe(200);
    expect(auditEntries(family, "member.enabled")).toHaveLength(1);
  });

  it("refuses a disabled member's set-up link", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const added = await send("POST", "/api/v1/members", {
      cookie: admin.cookie,
      payload: { username: "kid", displayName: "Kid", role: "child" },
    });
    const { member, setupLink } = added.json<{
      member: { id: string };
      setupLink: { url: string };
    }>();
    await send("PUT", `/api/v1/members/${member.id}/disabled`, {
      cookie: admin.cookie,
      payload: { disabled: true },
    });
    expectProblem(
      await send("POST", "/api/v1/setup", {
        payload: { token: setupTokenOf(setupLink.url), password: MEMBER_PASSWORD },
      }),
      400,
      problemTypes.setupLinkInvalid,
    );
  });
});

describe("DELETE /api/v1/members/:memberId/sessions", () => {
  it("ends every session of the member and tells what each held open", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    const other = await signInAgain("dad");
    const dadsSessions = sessionIdsOf(dad.member.id);
    const ended = endedSessions();

    const response = await send("DELETE", `/api/v1/members/${dad.member.id}/sessions`, {
      cookie: admin.cookie,
    });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ count: 2 });
    expect(ended.toSorted()).toEqual(dadsSessions.toSorted());
    expect(await signedIn(dad.cookie)).toBe(false);
    expect(await signedIn(other)).toBe(false);
    expect(await signedIn(admin.cookie)).toBe(true);
    expect(lastAuditEntry(family, "member.sessions-ended")).toMatchObject({
      details: { count: 2 },
      actor: { kind: "member", memberId: admin.member.id },
      targetMemberId: dad.member.id,
      outcome: "succeeded",
      userAgent: TEST_USER_AGENT,
    });
  });
});

describe("the audit log of managing members", () => {
  it("keeps no password, token or link in any row", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const dad = await family.makeSignedInMember({ role: "parent" });
    const kid = await family.makeSignedInMember({ role: "child", username: "kid" });

    const link = await send("POST", `/api/v1/members/${kid.member.id}/setup-link`, {
      cookie: admin.cookie,
    });
    const linkUrl = link.json<{ url: string }>().url;
    await send("POST", `/api/v1/members/${kid.member.id}/one-time-password`, {
      cookie: admin.cookie,
      payload: { password: ONE_TIME_PASSWORD },
    });
    const otpSignIn = await signIn("kid", ONE_TIME_PASSWORD);
    const otpToken = sessionTokenOf(otpSignIn) ?? "";
    const replaced = await send("POST", "/api/v1/account/one-time-password/replace", {
      cookie: sessionCookieHeader(otpToken),
      payload: { password: NEW_PASSWORD },
    });
    expect(replaced.statusCode, replaced.body).toBe(200);
    await send("PUT", `/api/v1/members/${dad.member.id}/admin`, {
      cookie: admin.cookie,
      payload: { isAdmin: true },
    });
    await send("PUT", `/api/v1/members/${dad.member.id}/admin`, {
      cookie: admin.cookie,
      payload: { isAdmin: false },
    });
    await send("DELETE", `/api/v1/members/${dad.member.id}/sessions`, { cookie: admin.cookie });
    await send("PUT", `/api/v1/members/${kid.member.id}/disabled`, {
      cookie: admin.cookie,
      payload: { disabled: true },
    });
    await send("PUT", `/api/v1/members/${kid.member.id}/disabled`, {
      cookie: admin.cookie,
      payload: { disabled: false },
    });
    const created = await send("POST", "/api/v1/invitations", {
      cookie: admin.cookie,
      payload: { role: "child" },
    });
    const invitationUrl = created.json<{ url: string }>().url;
    const invitationToken = setupTokenOf(invitationUrl);
    const joined = await send("POST", "/api/v1/invitations/accept", {
      payload: {
        token: invitationToken,
        username: "joiner",
        displayName: "Joiner",
        password: "the joiner's own pass phrase",
      },
    });
    expect(joined.statusCode, joined.body).toBe(200);
    const revoked = await send("POST", "/api/v1/invitations", {
      cookie: admin.cookie,
      payload: { role: "parent" },
    });
    const revokedUrl = revoked.json<{ url: string }>().url;
    await send(
      "DELETE",
      `/api/v1/invitations/${revoked.json<{ invitation: { id: string } }>().invitation.id}`,
      { cookie: admin.cookie },
    );

    const types = new Set(auditRows(family).map((row) => row["type"]));
    for (const type of [...managementTypes, "invitation.accepted", "password.changed"]) {
      expect(types, type).toContain(type);
    }
    const secrets = [
      MEMBER_PASSWORD,
      ONE_TIME_PASSWORD,
      NEW_PASSWORD,
      "the joiner's own pass phrase",
      admin.token,
      dad.token,
      kid.token,
      otpToken,
      sessionTokenOf(joined) ?? "",
      linkUrl,
      setupTokenOf(linkUrl),
      invitationUrl,
      invitationToken,
      revokedUrl,
      setupTokenOf(revokedUrl),
    ];
    for (const secret of secrets) expect(secret.length).toBeGreaterThan(0);
    const rows = auditRows(family);
    for (const row of rows) {
      for (const [column, value] of Object.entries(row)) {
        const text = Buffer.isBuffer(value) ? value.toString("utf8") : String(value);
        for (const secret of secrets) {
          expect(text, `${column} of a ${String(row["type"])} row`).not.toContain(secret);
        }
        expect(text, `${column} of a ${String(row["type"])} row`).not.toContain(family.origin);
      }
    }
  });
});
