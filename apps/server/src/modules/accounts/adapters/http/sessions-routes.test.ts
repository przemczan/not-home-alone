import {
  problemMediaType,
  problemTypes,
  type AccountSession,
  type ProblemType,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditEntries, TEST_USER_AGENT } from "../../../../../test/support/audit.ts";
import {
  makeFamily,
  MEMBER_PASSWORD,
  sessionCookieHeader,
  sessionTokenOf,
  sha256,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { SESSION_COOKIE } from "../../../../platform/http/session-cookie.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";

const HOUR_S = 60 * 60;

let family: Family;

beforeEach(async () => {
  family = await makeFamily();
});
afterEach(async () => {
  await family.close();
});

function get(url: string, cookie: string): Promise<LightMyRequestResponse> {
  return family.app.inject({ method: "GET", url, headers: { cookie } });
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
    remoteAddress: "203.0.113.9",
    ...(options.payload === undefined ? {} : { payload: options.payload }),
  });
}

function expectProblem(response: LightMyRequestResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json()).toMatchObject({ type, status });
}

/** Signs `username` in on another device; answers the response and its session cookie. */
async function signInOnAnotherDevice(
  username: string,
  sharedDevice?: boolean,
): Promise<{ response: LightMyRequestResponse; cookie: string; token: string }> {
  const response = await send("POST", "/api/v1/session", {
    payload: {
      username,
      password: MEMBER_PASSWORD,
      ...(sharedDevice === undefined ? {} : { sharedDevice }),
    },
  });
  expect(response.statusCode, response.body).toBe(200);
  const token = sessionTokenOf(response) ?? "";
  return { response, cookie: sessionCookieHeader(token), token };
}

function sessionCookieOf(response: LightMyRequestResponse) {
  return response.cookies.find((cookie) => cookie.name === SESSION_COOKIE);
}

function sessionIdOf(token: string): string {
  const row = family.database.sqlite
    .prepare<[], { id: string; token_hash: Buffer }>("SELECT id, token_hash FROM sessions")
    .all()
    .find((session) => session.token_hash.equals(sha256(token)));
  if (row === undefined) throw new Error("No session has this token");
  return row.id;
}

/** The ids of a member's rows in the sessions table, of one kind. */
function sessionIdsOfMember(memberId: string, sharedDevice: boolean): string[] {
  return family.database.sqlite
    .prepare<[string, number], { id: string }>(
      "SELECT id FROM sessions WHERE member_id = ? AND shared_device = ?",
    )
    .all(memberId, sharedDevice ? 1 : 0)
    .map((row) => row.id);
}

async function listSessions(cookie: string): Promise<AccountSession[]> {
  const response = await get("/api/v1/account/sessions", cookie);
  expect(response.statusCode, response.body).toBe(200);
  return response.json<{ sessions: AccountSession[] }>().sessions;
}

async function signedIn(cookie: string): Promise<boolean> {
  return (await get("/api/v1/session", cookie)).json<{ signedIn: boolean }>().signedIn;
}

async function parent(username: string): Promise<SignedInTestMember> {
  return family.makeSignedInMember({ role: "parent", username });
}

describe("a shared device", () => {
  it("is offered at sign-in: its cookie lasts 12 hours and its session ends after 1 hour unused", async () => {
    await parent("ola");
    const shared = await signInOnAnotherDevice("ola", true);

    expect(shared.response.json()).toMatchObject({ signedIn: true, sharedDevice: true });
    expect(sessionCookieOf(shared.response)).toMatchObject({ maxAge: 12 * HOUR_S });
    const ended: string[] = [];
    family.sessionEnded.onSessionEnded((id) => ended.push(id));
    const sessionId = sessionIdOf(shared.token);

    family.clock.advance({ minutes: 59 });
    expect(await signedIn(shared.cookie)).toBe(true);
    family.clock.advance({ minutes: 60 });

    expect(await signedIn(shared.cookie)).toBe(false);
    expect(ended).toEqual([sessionId]);
  });

  it("ends 12 hours after sign-in, however often it is used", async () => {
    await parent("ola");
    const shared = await signInOnAnotherDevice("ola", true);
    for (let minutes = 50; minutes < 12 * 60; minutes += 50) {
      family.clock.advance({ minutes: 50 });
      expect(await signedIn(shared.cookie)).toBe(true);
    }
    family.clock.advance({ minutes: 12 * 60 - 700 });
    expect(await signedIn(shared.cookie)).toBe(false);
  });

  it("isn't the default: a sign-in without it is an own-device session, for 180 days", async () => {
    await parent("ola");
    const own = await signInOnAnotherDevice("ola");
    expect(own.response.json()).toMatchObject({ sharedDevice: false });
    expect(sessionCookieOf(own.response)).toMatchObject({ maxAge: 180 * 24 * HOUR_S });
    expect((await get("/api/v1/session", own.cookie)).json()).toMatchObject({
      sharedDevice: false,
    });
  });

  it("keeps its kind and its at-most limit when the password is confirmed", async () => {
    await parent("ola");
    const shared = await signInOnAnotherDevice("ola", true);
    // Used every 50 minutes, so the hour unused never runs out.
    for (let minutes = 0; minutes < 250; minutes += 50) {
      family.clock.advance({ minutes: 50 });
      expect(await signedIn(shared.cookie)).toBe(true);
    }

    const confirmed = await send("POST", "/api/v1/session/confirm", {
      cookie: shared.cookie,
      payload: { password: MEMBER_PASSWORD },
    });

    expect(confirmed.statusCode, confirmed.body).toBe(200);
    expect(confirmed.json()).toMatchObject({ sharedDevice: true });
    expect(sessionCookieOf(confirmed)?.maxAge).toBe((12 * 60 - 250) * 60);
    const cookie = sessionCookieHeader(sessionTokenOf(confirmed) ?? "");
    for (let minutes = 250; minutes < 700; minutes += 50) {
      family.clock.advance({ minutes: 50 });
      expect(await signedIn(cookie)).toBe(true);
    }
    family.clock.advance({ minutes: 20 });
    expect(await signedIn(cookie)).toBe(false);
  });
});

describe("GET /api/v1/account/sessions", () => {
  it("lists the member's sessions that haven't ended, last used first, marking this device", async () => {
    const ola = await parent("ola");
    const shared = await signInOnAnotherDevice("ola", true);
    family.clock.advance({ minutes: 5 });
    expect(await signedIn(ola.cookie)).toBe(true);

    const sessions = await listSessions(ola.cookie);

    expect(sessions).toEqual([
      {
        id: sessionIdOf(ola.token),
        current: true,
        client: "browser",
        sharedDevice: false,
        userAgent: expect.any(String),
        ip: expect.any(String),
        signedInAt: expect.any(String),
        lastUsedAt: family.clock.now().toISOString(),
        endsAt: new Date(family.clock.now().getTime() + 30 * 24 * HOUR_S * 1000).toISOString(),
      },
      {
        id: sessionIdOf(shared.token),
        current: false,
        client: "browser",
        sharedDevice: true,
        userAgent: TEST_USER_AGENT,
        ip: "203.0.113.9",
        signedInAt: expect.any(String),
        lastUsedAt: expect.any(String),
        endsAt: new Date(
          new Date(sessions[1]?.lastUsedAt ?? "").getTime() + HOUR_S * 1000,
        ).toISOString(),
      },
    ]);
  });

  it("leaves out sessions that ended and never another member's", async () => {
    const ola = await parent("ola");
    await parent("ben");
    await signInOnAnotherDevice("ben");
    const shared = await signInOnAnotherDevice("ola", true);
    family.clock.advance({ minutes: 61 });

    const listed = (await listSessions(ola.cookie)).map((session) => session.id);

    expect(listed.toSorted()).toEqual(sessionIdsOfMember(ola.member.id, false).toSorted());
    expect(listed).not.toContain(sessionIdOf(shared.token));
  });

  it("needs a sign-in", async () => {
    const response = await family.app.inject({ method: "GET", url: "/api/v1/account/sessions" });
    expectProblem(response, 401, problemTypes.signInRequired);
  });
});

describe("DELETE /api/v1/account/sessions/:sessionId", () => {
  it("ends another device's session: its next request is signed out and what it holds closes", async () => {
    const ola = await parent("ola");
    const other = await signInOnAnotherDevice("ola", true);
    const otherId = sessionIdOf(other.token);
    const ended: string[] = [];
    family.sessionEnded.onSessionEnded((id) => ended.push(id));

    const response = await send("DELETE", `/api/v1/account/sessions/${otherId}`, {
      cookie: ola.cookie,
    });

    expect(response.statusCode, response.body).toBe(204);
    expect(sessionCookieOf(response)).toBeUndefined();
    expect(ended).toEqual([otherId]);
    expect(await signedIn(other.cookie)).toBe(false);
    expect(await signedIn(ola.cookie)).toBe(true);
    expect(auditEntries(family, "session.ended")).toEqual([
      expect.objectContaining({
        details: { reason: "ended-by-member", sessionId: otherId, sharedDevice: true },
        actor: { kind: "member", memberId: ola.member.id },
        targetMemberId: ola.member.id,
        outcome: "succeeded",
        ip: "203.0.113.9",
        userAgent: TEST_USER_AGENT,
      }),
    ]);
  });

  it("ends the current session and clears its cookie", async () => {
    const ola = await parent("ola");
    const response = await send("DELETE", `/api/v1/account/sessions/${sessionIdOf(ola.token)}`, {
      cookie: ola.cookie,
    });
    expect(response.statusCode, response.body).toBe(204);
    expect(sessionCookieOf(response)).toMatchObject({ value: "", maxAge: 0 });
    expect(await signedIn(ola.cookie)).toBe(false);
  });

  it("answers 404 for another member's session, and for an unknown one, ending nothing", async () => {
    const ola = await parent("ola");
    const ben = await parent("ben");
    const bensId = sessionIdOf(ben.token);

    expectProblem(
      await send("DELETE", `/api/v1/account/sessions/${bensId}`, { cookie: ola.cookie }),
      404,
      problemTypes.notFound,
    );
    expectProblem(
      await send("DELETE", `/api/v1/account/sessions/${crypto.randomUUID()}`, {
        cookie: ola.cookie,
      }),
      404,
      problemTypes.notFound,
    );
    expect(await signedIn(ben.cookie)).toBe(true);
    expect(auditEntries(family, "session.ended")).toEqual([]);
  });

  it("needs no recent sign-in", async () => {
    const ola = await family.makeSignedInMember({ role: "parent", isAdmin: true, recent: false });
    const response = await send("DELETE", `/api/v1/account/sessions/${sessionIdOf(ola.token)}`, {
      cookie: ola.cookie,
    });
    expect(response.statusCode, response.body).toBe(204);
  });
});

describe("DELETE /api/v1/account/sessions", () => {
  it("ends every session of the member, this one included, as one audit entry", async () => {
    const ola = await parent("ola");
    const ben = await parent("ben");
    const shared = await signInOnAnotherDevice("ola", true);
    const olas = [
      ...sessionIdsOfMember(ola.member.id, false),
      ...sessionIdsOfMember(ola.member.id, true),
    ];
    const ended: string[] = [];
    family.sessionEnded.onSessionEnded((id) => ended.push(id));

    const response = await send("DELETE", "/api/v1/account/sessions", { cookie: ola.cookie });

    expect(response.statusCode, response.body).toBe(204);
    expect(sessionCookieOf(response)).toMatchObject({ value: "", maxAge: 0 });
    expect(ended.toSorted()).toEqual(olas.toSorted());
    expect(await signedIn(ola.cookie)).toBe(false);
    expect(await signedIn(shared.cookie)).toBe(false);
    expect(await signedIn(ben.cookie)).toBe(true);
    expect(auditEntries(family, "session.ended")).toEqual([
      expect.objectContaining({
        details: { reason: "ended-all", count: olas.length },
        actor: { kind: "member", memberId: ola.member.id },
        targetMemberId: ola.member.id,
      }),
    ]);
  });
});

describe("the audit log of sessions", () => {
  it("records the session and its kind with each sign-in", async () => {
    await parent("ola");
    const shared = await signInOnAnotherDevice("ola", true);
    expect(auditEntries(family, "sign-in.succeeded").at(-1)).toMatchObject({
      details: { sessionId: sessionIdOf(shared.token), sharedDevice: true },
    });
  });
});
