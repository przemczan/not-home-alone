import { problemMediaType, problemTypes, type ProblemType } from "@nothomealone/contracts";
import type { LightMyRequestResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditEntries, auditRows } from "../test/support/audit.ts";
import {
  makeFamily,
  MEMBER_PASSWORD,
  sessionCookieHeader,
  sessionTokenOf,
  setupTokenOf,
  type Family,
  type SignedInTestMember,
} from "../test/support/members.ts";
import { NotAnAdmin, type SecondFactorResetter } from "./modules/accounts/index.ts";
import { apiHeaders } from "./test-support/test-app.ts";

const HOUR_MS = 60 * 60 * 1000;
const NEW_PASSWORD = "a brand new password for ola";

/** A second-factor resetter that remembers whom it reset, answering `hadOne` for each. */
class SpySecondFactors implements SecondFactorResetter {
  readonly calls: { familyId: string; memberId: string }[] = [];
  hadOne = false;

  resetFor(familyId: string, memberId: string): boolean {
    this.calls.push({ familyId, memberId });
    return this.hadOne;
  }
}

let family: Family;
let secondFactors: SpySecondFactors;

beforeEach(async () => {
  secondFactors = new SpySecondFactors();
  family = await makeFamily({ secondFactors });
});
afterEach(async () => {
  await family.close();
});

function post(url: string, payload: object, cookie?: string): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method: "POST",
    url,
    headers: { ...apiHeaders, ...(cookie === undefined ? {} : { cookie }) },
    remoteAddress: family.nextAddress(),
    payload,
  });
}

function expectProblem(response: LightMyRequestResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json()).toMatchObject({ type, status });
}

const signIn = (username: string, password: string) =>
  post("/api/v1/session", { username, password });

function sessionCountOf(memberId: string): number {
  return (
    family.database.sqlite
      .prepare<[string], { n: number }>("SELECT count(*) AS n FROM sessions WHERE member_id = ?")
      .get(memberId)?.n ?? 0
  );
}

async function makeAdmin(): Promise<SignedInTestMember> {
  return family.makeSignedInMember({ role: "parent", isAdmin: true, username: "ola" });
}

describe("reset-admin", () => {
  it.each([
    ["an unknown username", "nobody"],
    ["a parent who isn't an admin", "dad"],
    ["a child", "kid"],
    ["a disabled admin", "gran"],
  ])("refuses %s with NotAnAdmin and changes nothing", async (_case, username) => {
    const admin = await makeAdmin();
    await family.makeSignedInMember({ role: "parent", username: "dad" });
    await family.makeSignedInMember({ role: "child", username: "kid" });
    const gran = await family.makeSignedInMember({
      role: "parent",
      isAdmin: true,
      username: "gran",
    });
    family.database.sqlite
      .prepare("UPDATE members SET disabled_at = 1 WHERE id = ?")
      .run(gran.member.id);
    const state = (): unknown[] =>
      [
        "SELECT id, password_hash FROM members",
        "SELECT * FROM setup_links",
        "SELECT id FROM sessions",
      ].map((query) => family.database.sqlite.prepare(query).all());
    const before = state();
    const entries = auditRows(family).length;

    expect(() => family.resetAdmin(username)).toThrow(NotAnAdmin);

    expect(state()).toEqual(before);
    expect(auditRows(family)).toHaveLength(entries);
    expect(secondFactors.calls).toEqual([]);
    expect(sessionCountOf(admin.member.id)).toBeGreaterThan(0);
  });

  it("finds the admin by username in any case, spaces around it aside", async () => {
    const admin = await makeAdmin();
    family.resetAdmin("  OLA ");
    expect(auditEntries(family, "admin.reset")).toMatchObject([
      { targetMemberId: admin.member.id },
    ]);
  });

  it("removes the admin's password, so it no longer signs them in", async () => {
    await makeAdmin();
    family.resetAdmin("ola");
    expectProblem(await signIn("ola", MEMBER_PASSWORD), 401, problemTypes.signInFailed);
  });

  it("ends every session the admin had", async () => {
    const admin = await makeAdmin();
    const other = sessionTokenOf(await signIn("ola", MEMBER_PASSWORD)) ?? "";
    expect(sessionCountOf(admin.member.id)).toBe(2);

    family.resetAdmin("ola");

    expect(sessionCountOf(admin.member.id)).toBe(0);
    for (const cookie of [admin.cookie, sessionCookieHeader(other)]) {
      const members = await family.app.inject({
        method: "GET",
        url: "/api/v1/members",
        headers: { cookie },
      });
      expectProblem(members, 401, problemTypes.signInRequired);
    }
  });

  it("leaves the other members' sessions alone", async () => {
    await makeAdmin();
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    family.resetAdmin("ola");
    expect(sessionCountOf(dad.member.id)).toBeGreaterThan(0);
  });

  it("voids the admin's older unused links", async () => {
    await makeAdmin();
    const older = setupTokenOf(family.resetAdmin("ola").url);
    const newer = setupTokenOf(family.resetAdmin("ola").url);
    expectProblem(
      await post("/api/v1/setup-links/inspect", { token: older }),
      400,
      problemTypes.setupLinkInvalid,
    );
    expect((await post("/api/v1/setup-links/inspect", { token: newer })).statusCode).toBe(200);
    expect(
      family.database.sqlite.prepare("SELECT purpose FROM setup_links WHERE used_at IS NULL").all(),
    ).toEqual([{ purpose: "admin-reset" }]);
  });

  it("resets the admin's second factor through the resetter", async () => {
    const admin = await makeAdmin();
    family.resetAdmin("ola");
    expect(secondFactors.calls).toEqual([{ familyId: family.familyId, memberId: admin.member.id }]);
    expect(auditEntries(family, "admin.reset")[0]?.details).toMatchObject({ reset: ["password"] });
  });

  it("names the second factor among what was reset when the admin had one", async () => {
    await makeAdmin();
    secondFactors.hadOne = true;
    family.resetAdmin("ola");
    expect(auditEntries(family, "admin.reset")[0]?.details).toMatchObject({
      reset: ["password", "second-factor"],
    });
  });

  it("records one admin.reset entry by the server command, naming the admin", async () => {
    const admin = await makeAdmin();
    await signIn("ola", MEMBER_PASSWORD);
    const sessions = sessionCountOf(admin.member.id);
    const before = auditEntries(family).length;

    family.resetAdmin("ola");

    const after = auditEntries(family);
    expect(after).toHaveLength(before + 1);
    expect(after.at(-1)).toEqual({
      id: expect.any(String),
      type: "admin.reset",
      details: { reset: ["password"], sessionsEnded: sessions },
      at: family.clock.now().toISOString(),
      actor: { kind: "server-command", memberId: null },
      targetMemberId: admin.member.id,
      outcome: "succeeded",
      ip: null,
      userAgent: null,
    });
  });

  it("issues a link to the instance that expires an hour later", async () => {
    await makeAdmin();
    const link = family.resetAdmin("ola");
    expect(link.url).toMatch(new RegExp(`^${family.origin}/setup#[A-Za-z0-9_-]{43}$`));
    expect(link.expiresAt.getTime() - family.clock.now().getTime()).toBe(HOUR_MS);
    const token = setupTokenOf(link.url);

    family.clock.advance({ ms: HOUR_MS - 1 });
    expect((await post("/api/v1/setup-links/inspect", { token })).statusCode).toBe(200);
    family.clock.advance({ ms: 1 });
    expectProblem(
      await post("/api/v1/setup-links/inspect", { token }),
      400,
      problemTypes.setupLinkInvalid,
    );
    expectProblem(
      await post("/api/v1/setup", { token, password: NEW_PASSWORD }),
      400,
      problemTypes.setupLinkInvalid,
    );
  });

  it("issues a link where the admin sets a new password once, recorded as used for admin-reset", async () => {
    const admin = await makeAdmin();
    const token = setupTokenOf(family.resetAdmin("ola").url);

    const inspected = await post("/api/v1/setup-links/inspect", { token });
    expect(inspected.statusCode, inspected.body).toBe(200);
    expect(inspected.json()).toMatchObject({
      purpose: "admin-reset",
      username: "ola",
      role: "parent",
    });

    const setUp = await post("/api/v1/setup", { token, password: NEW_PASSWORD });
    expect(setUp.statusCode, setUp.body).toBe(200);
    expect(setUp.json()).toMatchObject({
      signedIn: true,
      member: { id: admin.member.id, username: "ola", isAdmin: true },
    });
    expect(auditEntries(family, "setup-link.used").at(-1)).toMatchObject({
      details: { purpose: "admin-reset" },
      actor: { kind: "member", memberId: admin.member.id },
      targetMemberId: admin.member.id,
      outcome: "succeeded",
    });

    expect((await signIn("ola", NEW_PASSWORD)).statusCode).toBe(200);
    expectProblem(await signIn("ola", MEMBER_PASSWORD), 401, problemTypes.signInFailed);
    expectProblem(
      await post("/api/v1/setup", { token, password: "yet another password here" }),
      400,
      problemTypes.setupLinkInvalid,
    );
  });
});

describe("setup-link", () => {
  it("records the link issued by the server command, for the first admin", () => {
    const link = family.issueFirstAdminSetupLink();
    expect(auditEntries(family)).toEqual([
      {
        id: expect.any(String),
        type: "setup-link.issued",
        details: {
          purpose: "first-admin",
          reason: "first-admin",
          expiresAt: link.expiresAt.toISOString(),
        },
        at: family.clock.now().toISOString(),
        actor: { kind: "server-command", memberId: null },
        targetMemberId: null,
        outcome: "succeeded",
        ip: null,
        userAgent: null,
      },
    ]);
  });

  it("sets up the first admin with the family's name and time zone, recorded as used for first-admin", async () => {
    const token = setupTokenOf(family.issueFirstAdminSetupLink().url);
    const setUp = await post("/api/v1/setup", {
      token,
      username: "ola",
      displayName: "Ola",
      familyName: "  Kowalscy ",
      timeZone: "Europe/Warsaw",
      password: MEMBER_PASSWORD,
    });
    expect(setUp.statusCode, setUp.body).toBe(200);
    const { member } = setUp.json<{ member: { id: string } }>();
    expect(setUp.json()).toMatchObject({
      family: { name: "Kowalscy", timeZone: "Europe/Warsaw" },
    });
    expect(family.database.sqlite.prepare("SELECT name, time_zone FROM families").all()).toEqual([
      { name: "Kowalscy", time_zone: "Europe/Warsaw" },
    ]);
    expect(auditEntries(family, "setup-link.used")).toMatchObject([
      { details: { purpose: "first-admin" }, actor: { kind: "member", memberId: member.id } },
    ]);
  });

  it("sets up a family with no name when the first admin gives none", async () => {
    const token = setupTokenOf(family.issueFirstAdminSetupLink().url);
    const setUp = await post("/api/v1/setup", {
      token,
      username: "ola",
      displayName: "Ola",
      familyName: "   ",
      timeZone: "UTC",
      password: MEMBER_PASSWORD,
    });
    expect(setUp.statusCode, setUp.body).toBe(200);
    expect(family.database.sqlite.prepare("SELECT name, time_zone FROM families").all()).toEqual([
      { name: null, time_zone: "UTC" },
    ]);
  });

  it.each([
    ["no time zone", {}],
    ["a time zone the server doesn't know", { timeZone: "Mars/Olympus_Mons" }],
    ["a name of 61 characters", { timeZone: "UTC", familyName: "x".repeat(61) }],
  ])("refuses a first admin giving %s, keeping the link usable", async (_case, extra) => {
    const token = setupTokenOf(family.issueFirstAdminSetupLink().url);
    const setUp = await post("/api/v1/setup", {
      token,
      username: "ola",
      displayName: "Ola",
      password: MEMBER_PASSWORD,
      ...extra,
    });
    expect(setUp.statusCode, setUp.body).toBe(400);
    expect(family.database.sqlite.prepare("SELECT name, time_zone FROM families").all()).toEqual([
      { name: null, time_zone: null },
    ]);
    expect((await post("/api/v1/setup-links/inspect", { token })).statusCode).toBe(200);
  });
});

describe("the server commands' audit entries", () => {
  it("never hold a link's token, its URL or a password", async () => {
    const firstLink = family.issueFirstAdminSetupLink().url;
    const firstToken = setupTokenOf(firstLink);
    const setUp = await post("/api/v1/setup", {
      token: firstToken,
      username: "ola",
      displayName: "Ola",
      timeZone: "Europe/Warsaw",
      password: MEMBER_PASSWORD,
    });
    expect(setUp.statusCode, setUp.body).toBe(200);
    const unusedResetLink = family.resetAdmin("ola").url;
    const resetLink = family.resetAdmin("ola").url;
    const resetToken = setupTokenOf(resetLink);
    const reset = await post("/api/v1/setup", { token: resetToken, password: NEW_PASSWORD });
    expect(reset.statusCode, reset.body).toBe(200);

    const entries = auditEntries(family);
    expect(new Set(entries.map((entry) => entry.type))).toEqual(
      new Set(["setup-link.issued", "setup-link.used", "admin.reset"]),
    );
    const secrets = [
      firstLink,
      firstToken,
      unusedResetLink,
      setupTokenOf(unusedResetLink),
      resetLink,
      resetToken,
      MEMBER_PASSWORD,
      NEW_PASSWORD,
    ];
    const serialised = [JSON.stringify(entries), JSON.stringify(auditRows(family))];
    for (const text of serialised) {
      expect(text).not.toContain("/setup#");
      for (const secret of secrets) expect(text).not.toContain(secret);
    }
  });
});
