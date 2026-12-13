import { problemMediaType, problemTypes, type ProblemType } from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditEntries, TEST_USER_AGENT } from "../../../test/support/audit.ts";
import { makeFamily, MEMBER_PASSWORD, type Family } from "../../../test/support/members.ts";
import { apiHeaders } from "../../test-support/test-app.ts";
import { DEFAULT_SECURITY_SETTINGS, SecuritySettings } from "./security-settings.ts";

const url = "/api/v1/settings/security";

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
    remoteAddress: "203.0.113.70",
    payload,
  });
}

async function signIn(
  username: string,
  password: string,
  remoteAddress: string,
): Promise<InjectResponse> {
  return family.app.inject({
    method: "POST",
    url: "/api/v1/session",
    headers: apiHeaders,
    remoteAddress,
    payload: { username, password },
  });
}

const validChange = {
  auditRetentionDays: 90,
  signInFailuresPerMinute: 10,
  signInFailuresPerHour: 50,
};

describe("GET /api/v1/settings/security", () => {
  it("answers an admin the defaults: 365 days, 30 a minute and 100 an hour", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const response = await getSettings(admin.cookie);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({
      auditRetentionDays: 365,
      signInFailuresPerMinute: 30,
      signInFailuresPerHour: 100,
    });
    expect(DEFAULT_SECURITY_SETTINGS).toEqual(response.json());
  });
});

describe("who may read and change the security settings", () => {
  it("refuses a signed-out caller on both routes", async () => {
    expectProblem(await getSettings(), 401, problemTypes.signInRequired);
    expectProblem(await putSettings(validChange), 401, problemTypes.signInRequired);
  });

  it.each([
    ["a parent who isn't an admin", "parent"],
    ["a child", "child"],
  ] as const)("refuses %s", async (_case, role) => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const member = await family.makeSignedInMember({ role });
    expectProblem(await getSettings(member.cookie), 403, problemTypes.forbidden);
    expectProblem(await putSettings(validChange, member.cookie), 403, problemTypes.forbidden);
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
    expect((await getSettings(admin.cookie)).json()).toEqual(DEFAULT_SECURITY_SETTINGS);
    expect(auditEntries(family, "settings.changed")).toEqual([]);

    const confirmed = await family.app.inject({
      method: "POST",
      url: "/api/v1/session/confirm",
      headers: { ...apiHeaders, cookie: admin.cookie },
      payload: { password: MEMBER_PASSWORD },
    });
    expect(confirmed.statusCode, confirmed.body).toBe(200);
    const token = confirmed.cookies.find((cookie) => cookie.name === "__Host-nha_session")?.value;
    const response = await putSettings(validChange, `__Host-nha_session=${token ?? ""}`);
    expect(response.statusCode, response.body).toBe(200);
  });
});

describe("PUT /api/v1/settings/security", () => {
  it.each([
    ["a retention under 30 days", { ...validChange, auditRetentionDays: 29 }],
    ["a retention over 3650 days", { ...validChange, auditRetentionDays: 3651 }],
    ["a retention that isn't a whole number", { ...validChange, auditRetentionDays: 90.5 }],
    ["no failures a minute", { ...validChange, signInFailuresPerMinute: 0 }],
    ["over 1000 failures a minute", { ...validChange, signInFailuresPerMinute: 1001 }],
    [
      "fewer failures an hour than a minute",
      { ...validChange, signInFailuresPerMinute: 20, signInFailuresPerHour: 19 },
    ],
    ["over 10000 failures an hour", { ...validChange, signInFailuresPerHour: 10_001 }],
    ["a missing setting", { auditRetentionDays: 90, signInFailuresPerMinute: 10 }],
    ["an extra field", { ...validChange, lockMinutes: 15 }],
    ["a setting given as text", { ...validChange, auditRetentionDays: "90" }],
  ])("answers validation-failed for %s and changes nothing", async (_case, payload) => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    expectProblem(await putSettings(payload, admin.cookie), 400, problemTypes.validationFailed);
    expect((await getSettings(admin.cookie)).json()).toEqual(DEFAULT_SECURITY_SETTINGS);
    expect(auditEntries(family, "settings.changed")).toEqual([]);
  });

  it("accepts the bounds themselves", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    for (const change of [
      { auditRetentionDays: 30, signInFailuresPerMinute: 1, signInFailuresPerHour: 1 },
      { auditRetentionDays: 3650, signInFailuresPerMinute: 1000, signInFailuresPerHour: 10_000 },
      { auditRetentionDays: 365, signInFailuresPerMinute: 1000, signInFailuresPerHour: 1000 },
    ]) {
      const response = await putSettings(change, admin.cookie);
      expect(response.statusCode, response.body).toBe(200);
      expect(response.json()).toEqual(change);
    }
  });

  it("changes every setting at once and keeps them", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const response = await putSettings(validChange, admin.cookie);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual(validChange);
    expect((await getSettings(admin.cookie)).json()).toEqual(validChange);
    expect(
      new SecuritySettings({
        db: family.database.db,
        familyId: family.familyId,
        clock: family.clock,
      }).current(),
    ).toEqual(validChange);
  });

  it("records the retention and the limits as separate entries, each with before and after", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    expect((await putSettings(validChange, admin.cookie)).statusCode).toBe(200);

    const common = {
      id: expect.any(String),
      type: "settings.changed",
      at: family.clock.now().toISOString(),
      actor: { kind: "member", memberId: admin.member.id },
      targetMemberId: null,
      outcome: "succeeded",
      ip: "203.0.113.70",
      userAgent: TEST_USER_AGENT,
    };
    expect(auditEntries(family, "settings.changed")).toEqual([
      {
        ...common,
        details: { setting: "audit-retention", before: { days: 365 }, after: { days: 90 } },
      },
      {
        ...common,
        details: {
          setting: "sign-in-limits",
          before: { failuresPerMinute: 30, failuresPerHour: 100 },
          after: { failuresPerMinute: 10, failuresPerHour: 50 },
        },
      },
    ]);
  });

  it("records only the settings that changed, and nothing for the same values again", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await putSettings({ ...DEFAULT_SECURITY_SETTINGS, auditRetentionDays: 400 }, admin.cookie);
    await putSettings({ ...DEFAULT_SECURITY_SETTINGS, auditRetentionDays: 400 }, admin.cookie);
    await putSettings(
      { auditRetentionDays: 400, signInFailuresPerMinute: 30, signInFailuresPerHour: 200 },
      admin.cookie,
    );
    expect(auditEntries(family, "settings.changed").map((entry) => entry.details)).toEqual([
      { setting: "audit-retention", before: { days: 365 }, after: { days: 400 } },
      {
        setting: "sign-in-limits",
        before: { failuresPerMinute: 30, failuresPerHour: 100 },
        after: { failuresPerMinute: 30, failuresPerHour: 200 },
      },
    ]);
  });

  it("deletes the entries past a shorter retention at once", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const old = auditEntries(family);
    expect(old.length).toBeGreaterThan(0);
    family.clock.advance({ days: 40 });
    // A fresh sign-in, for the recent sign-in the change needs.
    const signedIn = await signIn(admin.member.username, MEMBER_PASSWORD, "203.0.113.71");
    const token = signedIn.cookies.find((cookie) => cookie.name === "__Host-nha_session")?.value;
    const response = await putSettings(
      { ...DEFAULT_SECURITY_SETTINGS, auditRetentionDays: 30 },
      `__Host-nha_session=${token ?? ""}`,
    );
    expect(response.statusCode, response.body).toBe(200);
    const left = auditEntries(family).map((entry) => entry.id);
    for (const entry of old) expect(left).not.toContain(entry.id);
    expect(auditEntries(family, "settings.changed")).toHaveLength(1);
    expect(auditEntries(family, "sign-in.succeeded")).toHaveLength(1);
  });

  it("applies a new per-minute limit to failed sign-ins at once, with no restart", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const response = await putSettings(
      { ...DEFAULT_SECURITY_SETTINGS, signInFailuresPerMinute: 3 },
      admin.cookie,
    );
    expect(response.statusCode, response.body).toBe(200);

    const remoteAddress = "203.0.113.72";
    // A username each, so no account's own delay comes first.
    for (let i = 0; i < 3; i += 1) {
      expectProblem(
        await signIn(`sprayed${String(i)}`, "wrong password!", remoteAddress),
        401,
        problemTypes.signInFailed,
      );
    }
    const limited = await signIn(admin.member.username, MEMBER_PASSWORD, remoteAddress);
    expectProblem(limited, 429, problemTypes.rateLimited);
    expect(limited.headers["retry-after"]).toBe("60");
    expect(auditEntries(family, "sign-in.rate-limited")).toEqual([
      expect.objectContaining({
        details: { limit: "address", retryAfterSeconds: 60 },
        ip: remoteAddress,
        targetMemberId: admin.member.id,
      }),
    ]);

    // Raised again, the same address may go on at once.
    expect((await putSettings(DEFAULT_SECURITY_SETTINGS, admin.cookie)).statusCode).toBe(200);
    expect((await signIn(admin.member.username, MEMBER_PASSWORD, remoteAddress)).statusCode).toBe(
      200,
    );
  });

  it("applies a new per-hour limit at once too", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    expect(
      (
        await putSettings(
          { auditRetentionDays: 365, signInFailuresPerMinute: 2, signInFailuresPerHour: 4 },
          admin.cookie,
        )
      ).statusCode,
    ).toBe(200);
    const remoteAddress = "203.0.113.73";
    for (let i = 0; i < 4; i += 1) {
      if (i === 2) family.clock.advance({ minutes: 1 });
      expect(
        (await signIn(`sprayed${String(i)}`, "wrong password!", remoteAddress)).statusCode,
      ).toBe(401);
    }
    family.clock.advance({ minutes: 1 });
    const limited = await signIn(admin.member.username, MEMBER_PASSWORD, remoteAddress);
    expectProblem(limited, 429, problemTypes.rateLimited);
    expect(Number(limited.headers["retry-after"])).toBeGreaterThan(60);
  });
});
