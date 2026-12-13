import { problemMediaType, problemTypes, type ProblemType } from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditEntries, TEST_USER_AGENT } from "../../test/support/audit.ts";
import {
  makeFamily,
  MEMBER_PASSWORD,
  sessionCookieHeader,
  sessionTokenOf,
  type Family,
} from "../../test/support/members.ts";
import { apiHeaders } from "../test-support/test-app.ts";

const url = "/api/v1/settings/family";

let family: Family;

beforeEach(async () => {
  family = await makeFamily();
});
afterEach(async () => {
  await family.close();
});

function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

async function getSettings(cookie?: string): Promise<InjectResponse> {
  return family.app.inject({
    method: "GET",
    url,
    headers: cookie === undefined ? {} : { cookie },
  });
}

async function putSettings(
  payload: Record<string, unknown>,
  cookie?: string,
): Promise<InjectResponse> {
  return family.app.inject({
    method: "PUT",
    url,
    headers: {
      ...apiHeaders,
      "user-agent": TEST_USER_AGENT,
      ...(cookie === undefined ? {} : { cookie }),
    },
    remoteAddress: "203.0.113.80",
    payload,
  });
}

async function getSession(cookie?: string): Promise<InjectResponse> {
  return family.app.inject({
    method: "GET",
    url: "/api/v1/session",
    headers: cookie === undefined ? {} : { cookie },
  });
}

// The first admin the helpers set up confirms UTC and gives no name.
const asSetUp = { name: null, timeZone: "UTC" };
const validChange = { name: "Kowalscy", timeZone: "Europe/Warsaw" };

describe("GET /api/v1/settings/family", () => {
  it("answers an admin the name and time zone the first admin gave", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const response = await getSettings(admin.cookie);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual(asSetUp);
  });
});

describe("who may read and change the family settings", () => {
  it("refuses a signed-out caller on both routes", async () => {
    expectProblem(await getSettings(), 401, problemTypes.signInRequired);
    expectProblem(await putSettings(validChange), 401, problemTypes.signInRequired);
  });

  it.each([
    ["a parent who isn't an admin", "parent"],
    ["a child", "child"],
  ] as const)("refuses %s with 403 on both routes", async (_case, role) => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const member = await family.makeSignedInMember({ role });
    expectProblem(await getSettings(member.cookie), 403, problemTypes.forbidden);
    expectProblem(await putSettings(validChange, member.cookie), 403, problemTypes.forbidden);
    expect((await getSettings(admin.cookie)).json()).toEqual(asSetUp);
    expect(auditEntries(family, "settings.changed")).toEqual([]);
  });

  it("refuses a change from an admin without a recent sign-in, until they confirm it", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    family.clock.advance({ minutes: 10 });
    expectProblem(
      await putSettings(validChange, admin.cookie),
      403,
      problemTypes.recentSignInRequired,
    );
    expect((await getSettings(admin.cookie)).json()).toEqual(asSetUp);
    expect(auditEntries(family, "settings.changed")).toEqual([]);

    const confirmed = await family.app.inject({
      method: "POST",
      url: "/api/v1/session/confirm",
      headers: { ...apiHeaders, cookie: admin.cookie },
      payload: { password: MEMBER_PASSWORD },
    });
    expect(confirmed.statusCode, confirmed.body).toBe(200);
    const response = await putSettings(
      validChange,
      sessionCookieHeader(sessionTokenOf(confirmed) ?? ""),
    );
    expect(response.statusCode, response.body).toBe(200);
  });
});

describe("PUT /api/v1/settings/family", () => {
  it("saves the name trimmed and the time zone, answering them, and records one change", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const response = await putSettings(
      { name: "  Kowalscy ", timeZone: "Europe/Warsaw" },
      admin.cookie,
    );
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual(validChange);
    expect((await getSettings(admin.cookie)).json()).toEqual(validChange);

    expect(auditEntries(family, "settings.changed")).toEqual([
      {
        id: expect.any(String),
        type: "settings.changed",
        details: { setting: "family", before: asSetUp, after: validChange },
        at: family.clock.now().toISOString(),
        actor: { kind: "member", memberId: admin.member.id },
        targetMemberId: null,
        outcome: "succeeded",
        ip: "203.0.113.80",
        userAgent: TEST_USER_AGENT,
      },
    ]);
  });

  it("takes an empty name, or one of only spaces, as none", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await putSettings(validChange, admin.cookie);
    const response = await putSettings({ name: "   ", timeZone: "Europe/Warsaw" }, admin.cookie);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ name: null, timeZone: "Europe/Warsaw" });
    expect(auditEntries(family, "settings.changed").at(-1)?.details).toEqual({
      setting: "family",
      before: validChange,
      after: { name: null, timeZone: "Europe/Warsaw" },
    });
  });

  it("accepts UTC and a 60-character name", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const change = { name: "x".repeat(60), timeZone: "UTC" };
    const response = await putSettings(change, admin.cookie);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual(change);
  });

  it("records nothing when the values don't change", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const response = await putSettings({ name: "", timeZone: "UTC" }, admin.cookie);
    expect(response.statusCode, response.body).toBe(200);
    expect(auditEntries(family, "settings.changed")).toEqual([]);
  });

  it.each([
    ["a 61-character name", { name: "x".repeat(61), timeZone: "UTC" }],
    ["a time zone the server doesn't know", { name: "Kowalscy", timeZone: "Mars/Olympus_Mons" }],
    ["an empty time zone", { name: "Kowalscy", timeZone: "" }],
    ["a missing time zone", { name: "Kowalscy" }],
    ["a missing name", { timeZone: "UTC" }],
    ["a name given as a number", { name: 7, timeZone: "UTC" }],
    ["an extra field", { ...validChange, language: "pl" }],
  ])("answers validation-failed for %s and changes nothing", async (_case, payload) => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    expectProblem(await putSettings(payload, admin.cookie), 400, problemTypes.validationFailed);
    expect((await getSettings(admin.cookie)).json()).toEqual(asSetUp);
    expect(auditEntries(family, "settings.changed")).toEqual([]);
  });
});

describe("the family in the session's answer", () => {
  it("is in a signed-in member's session, as it is now", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    await putSettings(validChange, admin.cookie);
    const response = await getSession(child.cookie);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({ signedIn: true, family: validChange });
  });

  it("is never in a signed-out answer, nor is the family's name", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await putSettings(validChange, admin.cookie);
    for (const cookie of [undefined, sessionCookieHeader("made-up")]) {
      const response = await getSession(cookie);
      expect(response.statusCode, response.body).toBe(200);
      expect(response.json()).toEqual({
        signedIn: false,
        needsSetup: false,
        secondFactorPending: null,
      });
      expect(response.body).not.toContain("family");
      expect(response.body).not.toContain(validChange.name);
    }
  });
});
