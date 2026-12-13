import { problemMediaType, problemTypes, type ProblemType } from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditEntries, TEST_USER_AGENT } from "../../../test/support/audit.ts";
import {
  makeFamily,
  MEMBER_PASSWORD,
  sessionCookieHeader,
  sessionTokenOf,
  type Family,
} from "../../../test/support/members.ts";
import { apiHeaders } from "../../test-support/test-app.ts";

const url = "/api/v1/settings/session-lifetimes";

const defaults = {
  ownIdleMinutes: 30 * 24 * 60,
  ownMaxMinutes: 180 * 24 * 60,
  sharedIdleMinutes: 60,
  sharedMaxMinutes: 12 * 60,
};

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

function getLifetimes(cookie: string): Promise<InjectResponse> {
  return family.app.inject({ method: "GET", url, headers: { cookie } });
}

function putLifetimes(payload: Record<string, unknown>, cookie: string): Promise<InjectResponse> {
  return family.app.inject({
    method: "PUT",
    url,
    headers: { ...apiHeaders, "user-agent": TEST_USER_AGENT, cookie },
    remoteAddress: "203.0.113.70",
    payload,
  });
}

async function signedIn(cookie: string): Promise<boolean> {
  const response = await family.app.inject({
    method: "GET",
    url: "/api/v1/session",
    headers: { cookie },
  });
  return response.json<{ signedIn: boolean }>().signedIn;
}

describe("GET /api/v1/settings/session-lifetimes", () => {
  it("answers an admin the defaults: 30 and 180 days on an own device, 1 and 12 hours on a shared one", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const response = await getLifetimes(admin.cookie);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual(defaults);
  });

  it("is refused to a member who isn't an admin", async () => {
    const parent = await family.makeSignedInMember({ role: "parent" });
    expectProblem(await getLifetimes(parent.cookie), 403, problemTypes.forbidden);
  });
});

describe("PUT /api/v1/settings/session-lifetimes", () => {
  const changed = {
    ownIdleMinutes: 7 * 24 * 60,
    ownMaxMinutes: 30 * 24 * 60,
    sharedIdleMinutes: 15,
    sharedMaxMinutes: 2 * 60,
  };

  it("saves all four lifetimes, answers them and records the change with before and after", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    const response = await putLifetimes(changed, admin.cookie);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual(changed);
    expect((await getLifetimes(admin.cookie)).json()).toEqual(changed);
    expect(auditEntries(family, "settings.changed")).toEqual([
      expect.objectContaining({
        details: { setting: "session-lifetimes", before: defaults, after: changed },
        actor: { kind: "member", memberId: admin.member.id },
        ip: "203.0.113.70",
        userAgent: TEST_USER_AGENT,
      }),
    ]);
  });

  it("keeps the other security settings as they were", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await putLifetimes(changed, admin.cookie);
    const security = await family.app.inject({
      method: "GET",
      url: "/api/v1/settings/security",
      headers: { cookie: admin.cookie },
    });
    expect(security.json()).toEqual({
      auditRetentionDays: 365,
      signInFailuresPerMinute: 30,
      signInFailuresPerHour: 100,
    });
  });

  it("applies to sessions signed in before the change, with no restart", async () => {
    const admin = await family.makeSignedInMember({
      role: "parent",
      isAdmin: true,
      username: "ola",
    });
    const shared = await family.app.inject({
      method: "POST",
      url: "/api/v1/session",
      headers: apiHeaders,
      payload: { username: "ola", password: MEMBER_PASSWORD, sharedDevice: true },
    });
    const sharedCookie = sessionCookieHeader(sessionTokenOf(shared) ?? "");

    expect((await putLifetimes(changed, admin.cookie)).statusCode).toBe(200);
    family.clock.advance({ minutes: 15 });

    expect(await signedIn(sharedCookie)).toBe(false);
    expect(await signedIn(admin.cookie)).toBe(true);
  });

  it("needs a recent sign-in", async () => {
    const admin = await family.makeSignedInMember({
      role: "parent",
      isAdmin: true,
      recent: false,
    });
    expectProblem(
      await putLifetimes(changed, admin.cookie),
      403,
      problemTypes.recentSignInRequired,
    );
  });

  it("is refused to a member who isn't an admin", async () => {
    const parent = await family.makeSignedInMember({ role: "parent" });
    expectProblem(await putLifetimes(changed, parent.cookie), 403, problemTypes.forbidden);
  });

  it.each([
    ["an own-device unused limit under an hour", { ownIdleMinutes: 59 }],
    ["an own-device unused limit over 365 days", { ownIdleMinutes: 365 * 24 * 60 + 1 }],
    ["an own-device at-most limit below its unused limit", { ownMaxMinutes: 30 * 24 * 60 - 1 }],
    ["an own-device at-most limit over 3650 days", { ownMaxMinutes: 3650 * 24 * 60 + 1 }],
    ["a shared-device unused limit under 5 minutes", { sharedIdleMinutes: 4 }],
    ["a shared-device unused limit over 24 hours", { sharedIdleMinutes: 24 * 60 + 1 }],
    [
      "a shared-device at-most limit below its unused limit",
      { sharedIdleMinutes: 60, sharedMaxMinutes: 59 },
    ],
    ["a shared-device at-most limit over 7 days", { sharedMaxMinutes: 7 * 24 * 60 + 1 }],
    [
      "a shared-device unused limit above the own-device one",
      { ownIdleMinutes: 60, ownMaxMinutes: 60, sharedIdleMinutes: 61, sharedMaxMinutes: 61 },
    ],
    [
      "a shared-device at-most limit above the own-device one",
      { ownIdleMinutes: 60, ownMaxMinutes: 120, sharedIdleMinutes: 60, sharedMaxMinutes: 121 },
    ],
    ["a value that isn't whole", { sharedIdleMinutes: 30.5 }],
    ["a missing value", { sharedMaxMinutes: undefined }],
  ])("refuses %s, changing nothing", async (_case, change) => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    expectProblem(
      await putLifetimes({ ...defaults, ...change }, admin.cookie),
      400,
      problemTypes.validationFailed,
    );
    expect((await getLifetimes(admin.cookie)).json()).toEqual(defaults);
    expect(auditEntries(family, "settings.changed")).toEqual([]);
  });

  it("records nothing when saving the same values again", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    expect((await putLifetimes(defaults, admin.cookie)).statusCode).toBe(200);
    expect(auditEntries(family, "settings.changed")).toEqual([]);
  });
});
