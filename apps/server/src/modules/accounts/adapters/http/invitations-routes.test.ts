import {
  problemMediaType,
  problemTypes,
  type CreatedInvitation,
  type Invitation,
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
  sessionCookieHeader,
  sessionTokenOf,
  setupTokenOf,
  sha256,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const JOINER_PASSWORD = "the joiner's own pass phrase";

let family: Family;
let admin: SignedInTestMember;

beforeEach(async () => {
  family = await makeFamily();
  admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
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
  method: "POST" | "DELETE",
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

async function invite(
  details: { role: "parent" | "child"; lifetimeInDays?: number },
  by: SignedInTestMember = admin,
): Promise<CreatedInvitation & { token: string }> {
  const response = await send("POST", "/api/v1/invitations", {
    cookie: by.cookie,
    payload: details,
  });
  expect(response.statusCode, response.body).toBe(201);
  const created = response.json<CreatedInvitation>();
  return { ...created, token: setupTokenOf(created.url) };
}

function accept(
  token: string,
  details: { username?: string; displayName?: string; password?: string } = {},
): Promise<LightMyRequestResponse> {
  return send("POST", "/api/v1/invitations/accept", {
    payload: {
      token,
      username: details.username ?? "joiner",
      displayName: details.displayName ?? "Joiner",
      password: details.password ?? JOINER_PASSWORD,
    },
  });
}

function inspect(token: string): Promise<LightMyRequestResponse> {
  return send("POST", "/api/v1/invitations/inspect", { payload: { token } });
}

async function openInvitations(): Promise<Invitation[]> {
  const response = await get("/api/v1/invitations", admin.cookie);
  expect(response.statusCode, response.body).toBe(200);
  return response.json<{ invitations: Invitation[] }>().invitations;
}

describe("POST /api/v1/invitations", () => {
  it("makes an invitation lasting 7 days by default, whose link is shown once", async () => {
    const created = await invite({ role: "child" });

    expect(created.url).toMatch(new RegExp(`^${family.origin}/join#[A-Za-z0-9_-]{43}$`));
    expect(created.invitation).toEqual({
      id: expect.any(String),
      role: "child",
      createdBy: admin.member.id,
      createdAt: family.clock.now().toISOString(),
      expiresAt: new Date(family.clock.now().getTime() + 7 * DAY_MS).toISOString(),
      email: null,
      language: null,
      emailedAt: null,
    });
    expect(created.email).toEqual({ status: "none" });
    expect(lastAuditEntry(family, "invitation.created")).toEqual({
      id: expect.any(String),
      type: "invitation.created",
      details: {
        invitationId: created.invitation.id,
        role: "child",
        expiresAt: created.invitation.expiresAt,
      },
      at: family.clock.now().toISOString(),
      actor: { kind: "member", memberId: admin.member.id },
      targetMemberId: null,
      outcome: "succeeded",
      ip: expect.any(String),
      userAgent: TEST_USER_AGENT,
    });
  });

  it("lasts 1 or 30 days when asked, and no other number of days", async () => {
    for (const days of [1, 30]) {
      const created = await invite({ role: "parent", lifetimeInDays: days });
      expect(new Date(created.invitation.expiresAt).getTime() - family.clock.now().getTime()).toBe(
        days * DAY_MS,
      );
    }
    for (const lifetimeInDays of [0, 3, 365]) {
      expectProblem(
        await send("POST", "/api/v1/invitations", {
          cookie: admin.cookie,
          payload: { role: "child", lifetimeInDays },
        }),
        400,
        problemTypes.validationFailed,
      );
    }
  });

  it("stores only the token's SHA-256", async () => {
    const created = await invite({ role: "child" });
    const rows = family.database.sqlite
      .prepare<[], Record<string, unknown>>("SELECT * FROM invitations")
      .all();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.["token_hash"]).toEqual(sha256(created.token));
    expect(JSON.stringify(rows)).not.toContain(created.token);
  });
});

describe("GET /api/v1/invitations", () => {
  it("lists only the open invitations, newest first", async () => {
    const used = await invite({ role: "child" });
    family.clock.advance({ minutes: 1 });
    const revoked = await invite({ role: "child" });
    family.clock.advance({ minutes: 1 });
    await invite({ role: "child", lifetimeInDays: 1 });
    family.clock.advance({ minutes: 1 });
    const older = await invite({ role: "parent", lifetimeInDays: 30 });
    family.clock.advance({ minutes: 1 });
    const newer = await invite({ role: "child", lifetimeInDays: 7 });

    expect((await accept(used.token)).statusCode).toBe(200);
    expect(
      (
        await send("DELETE", `/api/v1/invitations/${revoked.invitation.id}`, {
          cookie: admin.cookie,
        })
      ).statusCode,
    ).toBe(204);
    family.clock.advance({ days: 1 });
    // The admin's sign-in was long ago; listing needs none recent.
    expect((await openInvitations()).map((invitation) => invitation.id)).toEqual([
      newer.invitation.id,
      older.invitation.id,
    ]);
  });
});

describe("accepting an invitation", () => {
  it("answers the role it joins with, without using it", async () => {
    const { token } = await invite({ role: "parent" });
    const response = await inspect(token);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ role: "parent", familyName: null });
    expect((await inspect(token)).statusCode).toBe(200);
  });

  it("joins with the invitation's role, never as an admin, and signs the new member in", async () => {
    const { token, invitation } = await invite({ role: "parent" });

    const response = await accept(token, { username: "New.Dad", displayName: "  Dad  " });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({
      signedIn: true,
      member: {
        id: expect.any(String),
        username: "new.dad",
        displayName: "Dad",
        role: "parent",
        isAdmin: false,
        language: null,
        colour: "orange",
        customColour: null,
        avatarUrl: null,
        passwordChangeRequired: false,
        secondFactorEnrolmentRequired: false,
        recoveryCodesRequired: false,
      },
      sharedDevice: false,
      recentSignInUntil: new Date(family.clock.now().getTime() + 10 * 60 * 1000).toISOString(),
      family: { name: null, timeZone: "UTC" },
    });
    const memberId = response.json<{ member: { id: string } }>().member.id;
    const cookie = sessionCookieHeader(sessionTokenOf(response) ?? "");
    expect((await get("/api/v1/session", cookie)).json()).toMatchObject({
      signedIn: true,
      member: { id: memberId, role: "parent", isAdmin: false },
    });
    // A Parent who isn't an admin: invitations stay the admin's.
    expectProblem(await get("/api/v1/invitations", cookie), 403, problemTypes.forbidden);
    const members = (await get("/api/v1/members", admin.cookie)).json<{
      members: { id: string; isAdmin: boolean; state: string }[];
    }>().members;
    expect(members.find((member) => member.id === memberId)).toMatchObject({
      isAdmin: false,
      state: "active",
    });
    expect(lastAuditEntry(family, "invitation.accepted")).toMatchObject({
      details: { invitationId: invitation.id, role: "parent" },
      actor: { kind: "member", memberId },
      targetMemberId: memberId,
      outcome: "succeeded",
    });
  });

  it("works once only", async () => {
    const { token } = await invite({ role: "child" });
    expect((await accept(token)).statusCode).toBe(200);

    expectProblem(
      await accept(token, { username: "another" }),
      400,
      problemTypes.invitationInvalid,
    );
    expectProblem(await inspect(token), 400, problemTypes.invitationInvalid);
    expect(auditEntries(family, "invitation.accepted")).toHaveLength(1);
  });

  it("stops working when it expires", async () => {
    const { token } = await invite({ role: "child", lifetimeInDays: 1 });
    family.clock.advance({ ms: DAY_MS - 1 });
    expect((await inspect(token)).statusCode).toBe(200);
    family.clock.advance({ ms: 1 });

    expectProblem(await inspect(token), 400, problemTypes.invitationInvalid);
    expectProblem(await accept(token), 400, problemTypes.invitationInvalid);
    expect(auditEntries(family, "invitation.accepted")).toEqual([]);
  });

  it("refuses an unknown token", async () => {
    expectProblem(await inspect("made-up"), 400, problemTypes.invitationInvalid);
    expectProblem(await accept("made-up"), 400, problemTypes.invitationInvalid);
  });

  it("leaves the invitation open when the username is taken or the password refused", async () => {
    const { token } = await invite({ role: "child" });
    const founder = (await get("/api/v1/session", admin.cookie)).json<{
      member: { username: string };
    }>().member.username;

    expectProblem(await accept(token, { username: founder }), 409, problemTypes.usernameTaken);
    expectProblem(await accept(token, { password: "short" }), 422, problemTypes.passwordRejected);
    expect((await accept(token)).statusCode).toBe(200);
  });
});

describe("DELETE /api/v1/invitations/:invitationId", () => {
  it("revokes an open invitation, so its link stops working", async () => {
    const { token, invitation } = await invite({ role: "child" });

    const response = await send("DELETE", `/api/v1/invitations/${invitation.id}`, {
      cookie: admin.cookie,
    });

    expect(response.statusCode, response.body).toBe(204);
    expectProblem(await inspect(token), 400, problemTypes.invitationInvalid);
    expectProblem(await accept(token), 400, problemTypes.invitationInvalid);
    expect(await openInvitations()).toEqual([]);
    expect(lastAuditEntry(family, "invitation.revoked")).toMatchObject({
      details: { invitationId: invitation.id },
      actor: { kind: "member", memberId: admin.member.id },
      targetMemberId: null,
      outcome: "succeeded",
    });
  });

  it("answers 404 for one that isn't open: revoked, used, expired or unknown", async () => {
    const revoked = await invite({ role: "child" });
    const used = await invite({ role: "child" });
    const expired = await invite({ role: "child", lifetimeInDays: 1 });
    await send("DELETE", `/api/v1/invitations/${revoked.invitation.id}`, { cookie: admin.cookie });
    expect((await accept(used.token)).statusCode).toBe(200);
    family.clock.advance({ days: 1 });
    // A fresh sign-in, so the recent sign-in the route needs isn't what answers.
    const fresh = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    for (const id of [
      revoked.invitation.id,
      used.invitation.id,
      expired.invitation.id,
      crypto.randomUUID(),
    ]) {
      expectProblem(
        await send("DELETE", `/api/v1/invitations/${id}`, { cookie: fresh.cookie }),
        404,
        problemTypes.notFound,
      );
    }
    expect(auditEntries(family, "invitation.revoked")).toHaveLength(1);
  });

  it("refuses a Parent who isn't an admin, leaving the invitation open", async () => {
    const { token, invitation } = await invite({ role: "child" });
    const parent = await family.makeSignedInMember({ role: "parent" });
    expectProblem(
      await send("DELETE", `/api/v1/invitations/${invitation.id}`, { cookie: parent.cookie }),
      403,
      problemTypes.forbidden,
    );
    expect((await inspect(token)).statusCode).toBe(200);
  });
});
