import {
  AUDIT_LOG_PAGE_SIZE,
  problemMediaType,
  problemTypes,
  type AuditEntry,
  type AuditPage,
  type ProblemType,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditEntries } from "../../../test/support/audit.ts";
import {
  makeFamily,
  MEMBER_PASSWORD,
  type Family,
  type SignedInTestMember,
} from "../../../test/support/members.ts";
import { apiHeaders } from "../../test-support/test-app.ts";

const HOUR_MS = 60 * 60 * 1000;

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

async function get(
  url: string,
  query: Record<string, string> = {},
  cookie?: string,
): Promise<InjectResponse> {
  return family.app.inject({
    method: "GET",
    url,
    query,
    headers: cookie === undefined ? {} : { cookie },
  });
}

async function page(
  member: SignedInTestMember,
  query: Record<string, string> = {},
  url = "/api/v1/audit-log",
): Promise<AuditPage> {
  const response = await get(url, query, member.cookie);
  expect(response.statusCode, response.body).toBe(200);
  return response.json<AuditPage>();
}

async function signIn(username: string, password: string): Promise<InjectResponse> {
  return family.app.inject({
    method: "POST",
    url: "/api/v1/session",
    headers: apiHeaders,
    remoteAddress: family.nextAddress(),
    payload: { username, password },
  });
}

const kinds = (entries: readonly AuditEntry[]): string[] =>
  entries.map((entry) => `${entry.type} ${entry.outcome} ${entry.targetMemberId ?? "-"}`);

interface Story {
  readonly admin: SignedInTestMember;
  readonly parent: SignedInTestMember;
  readonly t0: Date;
  readonly t1: Date;
  readonly t2: Date;
}

/**
 * At t0 the admin and a parent are set up, the admin with their authenticator app and recovery
 * codes (the admin signs in again to add the parent); at t1 the
 * parent and an unknown username fail to sign in; at t2 the parent signs in, fails a confirmation,
 * and signs out.
 */
async function story(): Promise<Story> {
  const t0 = family.clock.now();
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true, username: "ola" });
  const parent = await family.makeSignedInMember({ role: "parent", username: "dad" });

  family.clock.advance({ ms: HOUR_MS });
  const t1 = family.clock.now();
  expect((await signIn("dad", "wrong password!")).statusCode).toBe(401);
  expect((await signIn("nobody", "wrong password!")).statusCode).toBe(401);

  family.clock.advance({ ms: HOUR_MS });
  const t2 = family.clock.now();
  const signedIn = await signIn("dad", MEMBER_PASSWORD);
  expect(signedIn.statusCode).toBe(200);
  const cookie = signedIn.headers["set-cookie"];
  const sessionCookie = (Array.isArray(cookie) ? cookie[0] : cookie)?.split(";")[0] ?? "";
  const confirm = await family.app.inject({
    method: "POST",
    url: "/api/v1/session/confirm",
    headers: { ...apiHeaders, cookie: sessionCookie },
    payload: { password: "wrong password!" },
  });
  expect(confirm.statusCode).toBe(401);
  const signOut = await family.app.inject({
    method: "DELETE",
    url: "/api/v1/session",
    headers: { ...apiHeaders, cookie: sessionCookie },
  });
  expect(signOut.statusCode).toBe(200);
  return { admin, parent, t0, t1, t2 };
}

describe("GET /api/v1/audit-log", () => {
  it("lists every entry to an admin, newest first", async () => {
    const { admin, parent, t0, t2 } = await story();
    const { entries, nextCursor } = await page(admin);
    expect(nextCursor).toBeNull();
    expect(entries.map((entry) => entry.id).toSorted()).toEqual(
      auditEntries(family)
        .map((entry) => entry.id)
        .toSorted(),
    );
    expect(entries).toHaveLength(13);
    expect(entries[0]?.at).toBe(t2.toISOString());
    expect(entries.at(-1)?.at).toBe(t0.toISOString());
    const times = entries.map((entry) => entry.at);
    expect(times.toSorted().toReversed()).toEqual(times);
    expect(entries).toContainEqual(
      expect.objectContaining({
        type: "setup-link.issued",
        actor: { kind: "member", memberId: admin.member.id },
        targetMemberId: parent.member.id,
      }),
    );
  });

  it("filters by type", async () => {
    const { parent, admin, t1 } = await story();
    const { entries } = await page(admin, { type: "sign-in.failed" });
    expect(kinds(entries).toSorted()).toEqual(
      [`sign-in.failed failed ${parent.member.id}`, "sign-in.failed failed -"].toSorted(),
    );
    expect(entries.every((entry) => entry.at === t1.toISOString())).toBe(true);
  });

  it("filters by area", async () => {
    const { admin, parent } = await story();
    expect(kinds((await page(admin, { area: "sign-in" })).entries).toSorted()).toEqual(
      [
        `sign-in.succeeded succeeded ${admin.member.id}`,
        `sign-in.failed failed ${parent.member.id}`,
        "sign-in.failed failed -",
        `sign-in.succeeded succeeded ${parent.member.id}`,
        `sign-in.confirmed failed ${parent.member.id}`,
      ].toSorted(),
    );
    expect(kinds((await page(admin, { area: "setup-link" })).entries).toSorted()).toEqual(
      [
        "setup-link.issued succeeded -",
        `setup-link.used succeeded ${admin.member.id}`,
        `setup-link.issued succeeded ${parent.member.id}`,
        `setup-link.used succeeded ${parent.member.id}`,
      ].toSorted(),
    );
    expect(kinds((await page(admin, { area: "sign-out" })).entries)).toEqual([
      `sign-out succeeded ${parent.member.id}`,
    ]);
    expect((await page(admin, { area: "module" })).entries).toEqual([]);
  });

  it("filters by a member, who did it or had it done to them", async () => {
    const { admin, parent } = await story();
    const { entries } = await page(admin, { memberId: parent.member.id });
    expect(kinds(entries).toSorted()).toEqual(
      [
        `member.added succeeded ${parent.member.id}`,
        `setup-link.issued succeeded ${parent.member.id}`,
        `setup-link.used succeeded ${parent.member.id}`,
        `sign-in.failed failed ${parent.member.id}`,
        `sign-in.succeeded succeeded ${parent.member.id}`,
        `sign-in.confirmed failed ${parent.member.id}`,
        `sign-out succeeded ${parent.member.id}`,
      ].toSorted(),
    );
    // The admin added the parent and issued their link: theirs too.
    const adminEntries = (await page(admin, { memberId: admin.member.id })).entries;
    expect(kinds(adminEntries).toSorted()).toEqual(
      [
        `second-factor.added succeeded ${admin.member.id}`,
        `recovery-codes.generated succeeded ${admin.member.id}`,
        `setup-link.used succeeded ${admin.member.id}`,
        `sign-in.succeeded succeeded ${admin.member.id}`,
        `member.added succeeded ${parent.member.id}`,
        `setup-link.issued succeeded ${parent.member.id}`,
      ].toSorted(),
    );
    expect((await page(admin, { memberId: "no-such-member" })).entries).toEqual([]);
  });

  it("filters by outcome", async () => {
    const { admin, parent } = await story();
    expect(kinds((await page(admin, { outcome: "failed" })).entries).toSorted()).toEqual(
      [
        `sign-in.failed failed ${parent.member.id}`,
        "sign-in.failed failed -",
        `sign-in.confirmed failed ${parent.member.id}`,
      ].toSorted(),
    );
    expect((await page(admin, { outcome: "refused" })).entries).toEqual([]);
  });

  it("filters by time, from inclusive and to exclusive", async () => {
    const { admin, t0, t1, t2 } = await story();
    const between = await page(admin, { from: t1.toISOString(), to: t2.toISOString() });
    expect(between.entries).toHaveLength(2);
    expect(between.entries.every((entry) => entry.at === t1.toISOString())).toBe(true);
    expect((await page(admin, { from: t2.toISOString() })).entries).toHaveLength(3);
    expect((await page(admin, { to: t1.toISOString() })).entries).toHaveLength(8);
    expect(
      (await page(admin, { from: t0.toISOString(), to: new Date(t0.getTime() + 1).toISOString() }))
        .entries,
    ).toHaveLength(8);
  });

  it("narrows each filter by the others", async () => {
    const { admin, parent, t2 } = await story();
    const { entries } = await page(admin, {
      area: "sign-in",
      memberId: parent.member.id,
      outcome: "failed",
      from: t2.toISOString(),
    });
    expect(kinds(entries)).toEqual([`sign-in.confirmed failed ${parent.member.id}`]);
  });

  it("pages through entries of the same time, each once", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    // Each with a username of its own from an address of its own, so no limit comes first.
    for (let i = 0; i < AUDIT_LOG_PAGE_SIZE + 7; i += 1) {
      expect((await signIn(`tried${String(i)}`, "wrong password!")).statusCode).toBe(401);
    }
    const all = auditEntries(family);
    expect(all.length).toBeGreaterThan(AUDIT_LOG_PAGE_SIZE);

    const first = await page(admin);
    expect(first.entries).toHaveLength(AUDIT_LOG_PAGE_SIZE);
    expect(first.nextCursor).not.toBeNull();
    const second = await page(admin, { cursor: first.nextCursor ?? "" });
    expect(second.entries).toHaveLength(all.length - AUDIT_LOG_PAGE_SIZE);
    expect(second.nextCursor).toBeNull();
    const ids = [...first.entries, ...second.entries].map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.toSorted()).toEqual(all.map((entry) => entry.id).toSorted());

    // A filter pages too.
    const failed = await page(admin, { type: "sign-in.failed" });
    expect(failed.entries).toHaveLength(AUDIT_LOG_PAGE_SIZE);
    const failedRest = await page(admin, {
      type: "sign-in.failed",
      cursor: failed.nextCursor ?? "",
    });
    expect(failedRest.entries).toHaveLength(7);
    expect(failedRest.nextCursor).toBeNull();
  });

  it("refuses a cursor it never answered and a filter it doesn't know", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    for (const query of [
      { cursor: "made-up" },
      { cursor: Buffer.from(JSON.stringify(["x", 1])).toString("base64url") },
    ]) {
      expectProblem(
        await get("/api/v1/audit-log", query, admin.cookie),
        400,
        problemTypes.badRequest,
      );
    }
    for (const query of [
      { type: "sign-in.nope" },
      { area: "shopping" },
      { outcome: "maybe" },
      { from: "yesterday" },
      { unknown: "1" },
    ]) {
      expectProblem(
        await get("/api/v1/audit-log", query, admin.cookie),
        400,
        problemTypes.validationFailed,
      );
    }
  });

  it.each([
    ["a parent who isn't an admin", "parent"],
    ["a child", "child"],
  ] as const)("refuses %s", async (_case, role) => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const member = await family.makeSignedInMember({ role });
    expectProblem(await get("/api/v1/audit-log", {}, member.cookie), 403, problemTypes.forbidden);
  });

  it("asks a signed-out caller to sign in", async () => {
    expectProblem(await get("/api/v1/audit-log"), 401, problemTypes.signInRequired);
  });
});

describe("GET /api/v1/account/sign-ins", () => {
  it("lists only the caller's own sign-ins, failed sign-ins, confirmations and sign-outs", async () => {
    const { admin, parent, t1, t2 } = await story();
    const own = await page(parent, {}, "/api/v1/account/sign-ins");
    expect(own.nextCursor).toBeNull();
    expect(
      own.entries.map((entry) => `${entry.type} ${entry.outcome} ${entry.at}`).toSorted(),
    ).toEqual(
      [
        `sign-in.failed failed ${t1.toISOString()}`,
        `sign-in.succeeded succeeded ${t2.toISOString()}`,
        `sign-in.confirmed failed ${t2.toISOString()}`,
        `sign-out succeeded ${t2.toISOString()}`,
      ].toSorted(),
    );
    expect(own.entries.every((entry) => entry.targetMemberId === parent.member.id)).toBe(true);
    // Newest first.
    expect(own.entries.at(-1)?.type).toBe("sign-in.failed");

    const adminOwn = await page(admin, {}, "/api/v1/account/sign-ins");
    expect(kinds(adminOwn.entries)).toEqual([`sign-in.succeeded succeeded ${admin.member.id}`]);
  });

  it("lists a child's own too", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child", username: "kid" });
    expect((await signIn("kid", "wrong password!")).statusCode).toBe(401);
    const own = await page(child, {}, "/api/v1/account/sign-ins");
    expect(kinds(own.entries)).toEqual([`sign-in.failed failed ${child.member.id}`]);
  });

  it("asks a signed-out caller to sign in", async () => {
    expectProblem(await get("/api/v1/account/sign-ins"), 401, problemTypes.signInRequired);
  });
});
