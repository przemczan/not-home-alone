import {
  CALENDAR_MODULE_KEY,
  CHAT_MODULE_KEY,
  DOCUMENTS_MODULE_KEY,
  LOCATION_MODULE_KEY,
  NOTES_MODULE_KEY,
  problemMediaType,
  problemTypes,
  REWARDS_MODULE_KEY,
  SHOPPING_LIST_MODULE_KEY,
  TASKS_MODULE_KEY,
  type ProblemType,
  WEBHOOKS_MODULE_KEY,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  FIXTURE_MODULE_KEY,
  fixtureModule,
  fixtureRoutes,
} from "../../../../../test/fixture-module/index.ts";
import { auditEntries, TEST_USER_AGENT } from "../../../../../test/support/audit.ts";
import { makeFamily, type Family } from "../../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../../modules.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";

let family: Family;

beforeEach(async () => {
  // Shopping list: everyone edits. The fixture: Parents edit, Children view.
  family = await makeFamily({ modules: [...instanceModules, fixtureModule()] });
});
afterEach(async () => {
  await family.close();
});

const urlOf = (memberId: string): string => `/api/v1/members/${memberId}/permissions`;

function get(url: string, cookie: string): Promise<LightMyRequestResponse> {
  return family.app.inject({ method: "GET", url, headers: { cookie } });
}

function put(
  memberId: string,
  cookie: string,
  permissions: Readonly<Record<string, string>>,
): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method: "PUT",
    url: urlOf(memberId),
    headers: { ...apiHeaders, "user-agent": TEST_USER_AGENT, cookie },
    remoteAddress: family.nextAddress(),
    payload: { permissions },
  });
}

function addNote(cookie: string): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method: "POST",
    url: fixtureRoutes.addNote.path,
    headers: { ...apiHeaders, cookie },
    payload: { text: "milk" },
  });
}

function expectProblem(response: LightMyRequestResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json()).toMatchObject({ type, status });
}

/** A Child's permissions with nothing set for them. */
const childDefaults = [
  { key: SHOPPING_LIST_MODULE_KEY, permission: "edit", roleDefault: "edit", overridden: false },
  { key: CALENDAR_MODULE_KEY, permission: "view", roleDefault: "view", overridden: false },
  { key: CHAT_MODULE_KEY, permission: "edit", roleDefault: "edit", overridden: false },
  { key: TASKS_MODULE_KEY, permission: "view", roleDefault: "view", overridden: false },
  { key: REWARDS_MODULE_KEY, permission: "view", roleDefault: "view", overridden: false },
  { key: NOTES_MODULE_KEY, permission: "edit", roleDefault: "edit", overridden: false },
  { key: LOCATION_MODULE_KEY, permission: "edit", roleDefault: "edit", overridden: false },
  { key: DOCUMENTS_MODULE_KEY, permission: "view", roleDefault: "view", overridden: false },
  { key: FIXTURE_MODULE_KEY, permission: "view", roleDefault: "view", overridden: false },
];

function permissionEntries(): unknown[] {
  return auditEntries(family, "member.permissions-changed");
}

describe("GET and PUT /api/v1/members/:memberId/permissions", () => {
  it("lets a Parent read a Child's permission on every module, then set them", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });

    const read = await get(urlOf(child.member.id), parent.cookie);
    expect(read.statusCode, read.body).toBe(200);
    expect(read.json()).toEqual({ permissions: childDefaults });

    const set = await put(child.member.id, parent.cookie, {
      [FIXTURE_MODULE_KEY]: "edit",
      [SHOPPING_LIST_MODULE_KEY]: "view",
    });
    const expected = {
      permissions: [
        {
          key: SHOPPING_LIST_MODULE_KEY,
          permission: "view",
          roleDefault: "edit",
          overridden: true,
        },
        { key: CALENDAR_MODULE_KEY, permission: "view", roleDefault: "view", overridden: false },
        { key: CHAT_MODULE_KEY, permission: "edit", roleDefault: "edit", overridden: false },
        { key: TASKS_MODULE_KEY, permission: "view", roleDefault: "view", overridden: false },
        { key: REWARDS_MODULE_KEY, permission: "view", roleDefault: "view", overridden: false },
        { key: NOTES_MODULE_KEY, permission: "edit", roleDefault: "edit", overridden: false },
        { key: LOCATION_MODULE_KEY, permission: "edit", roleDefault: "edit", overridden: false },
        { key: DOCUMENTS_MODULE_KEY, permission: "view", roleDefault: "view", overridden: false },
        { key: FIXTURE_MODULE_KEY, permission: "edit", roleDefault: "view", overridden: true },
      ],
    };
    expect(set.statusCode, set.body).toBe(200);
    expect(set.json()).toEqual(expected);
    expect((await get(urlOf(child.member.id), parent.cookie)).json()).toEqual(expected);

    // Back to the default: it follows the default again.
    const reset = await put(child.member.id, parent.cookie, { [FIXTURE_MODULE_KEY]: "view" });
    expect(reset.json<{ permissions: unknown[] }>().permissions.at(-1)).toEqual(
      childDefaults.at(-1),
    );
  });

  it("records one audit entry per save, with each changed module", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });

    await put(child.member.id, parent.cookie, {
      [FIXTURE_MODULE_KEY]: "none",
      [SHOPPING_LIST_MODULE_KEY]: "view",
    });
    // Unchanged: no entry.
    await put(child.member.id, parent.cookie, { [FIXTURE_MODULE_KEY]: "none" });

    expect(permissionEntries()).toEqual([
      expect.objectContaining({
        type: "member.permissions-changed",
        details: {
          changes: [
            { module: FIXTURE_MODULE_KEY, before: "view", after: "none" },
            { module: SHOPPING_LIST_MODULE_KEY, before: "edit", after: "view" },
          ],
        },
        actor: { kind: "member", memberId: parent.member.id },
        targetMemberId: child.member.id,
        outcome: "succeeded",
        userAgent: TEST_USER_AGENT,
      }),
    ]);
  });

  it("refuses a Child, reading or setting", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    const otherChild = await family.makeSignedInMember({ role: "child" });

    for (const target of [child, otherChild]) {
      expectProblem(await get(urlOf(target.member.id), child.cookie), 403, problemTypes.forbidden);
      expectProblem(
        await put(target.member.id, child.cookie, { [FIXTURE_MODULE_KEY]: "edit" }),
        403,
        problemTypes.forbidden,
      );
    }
    expect(permissionEntries()).toEqual([]);
  });

  it("refuses a Parent who isn't an admin on another Parent, but lets an admin set a Parent's", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const otherParent = await family.makeSignedInMember({ role: "parent" });

    for (const target of [otherParent, admin]) {
      expectProblem(await get(urlOf(target.member.id), parent.cookie), 403, problemTypes.forbidden);
      expectProblem(
        await put(target.member.id, parent.cookie, { [FIXTURE_MODULE_KEY]: "none" }),
        403,
        problemTypes.forbidden,
      );
    }
    expect(permissionEntries()).toEqual([]);

    const set = await put(otherParent.member.id, admin.cookie, { [FIXTURE_MODULE_KEY]: "view" });
    expect(set.statusCode, set.body).toBe(200);
    expect(set.json<{ permissions: unknown[] }>().permissions).toContainEqual({
      key: FIXTURE_MODULE_KEY,
      permission: "view",
      roleDefault: "edit",
      overridden: true,
    });
  });

  it("refuses everyone their own, an admin too", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });

    for (const member of [admin, parent]) {
      expectProblem(await get(urlOf(member.member.id), member.cookie), 403, problemTypes.forbidden);
      expectProblem(
        await put(member.member.id, member.cookie, { [FIXTURE_MODULE_KEY]: "view" }),
        403,
        problemTypes.forbidden,
      );
    }
    expect(permissionEntries()).toEqual([]);
  });

  it("answers 404 for a member the family doesn't have, or another family's", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const elsewhere = await family.makeSignedInMember({ role: "child" });
    family.database.sqlite
      .prepare("INSERT INTO families (id, created_at) VALUES ('other-family', 0)")
      .run();
    family.database.sqlite
      .prepare("UPDATE members SET family_id = 'other-family' WHERE id = ?")
      .run(elsewhere.member.id);

    for (const memberId of [crypto.randomUUID(), elsewhere.member.id]) {
      expectProblem(await get(urlOf(memberId), admin.cookie), 404, problemTypes.notFound);
      expectProblem(
        await put(memberId, admin.cookie, { [FIXTURE_MODULE_KEY]: "none" }),
        404,
        problemTypes.notFound,
      );
    }
    expect(permissionEntries()).toEqual([]);
  });

  it("needs a recent sign-in to set, not to read", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true, recent: false });
    const child = await family.makeSignedInMember({ role: "child" });

    expect((await get(urlOf(child.member.id), admin.cookie)).statusCode).toBe(200);
    expectProblem(
      await put(child.member.id, admin.cookie, { [FIXTURE_MODULE_KEY]: "none" }),
      403,
      problemTypes.recentSignInRequired,
    );
    expect((await get(urlOf(child.member.id), admin.cookie)).json()).toEqual({
      permissions: childDefaults,
    });
    expect(permissionEntries()).toEqual([]);
  });

  it("refuses a module the instance doesn't have, changing none of the others", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });

    expectProblem(
      await put(child.member.id, admin.cookie, {
        [FIXTURE_MODULE_KEY]: "none",
        "no-such-module": "view",
      }),
      404,
      problemTypes.moduleNotFound,
    );
    expect((await get(urlOf(child.member.id), admin.cookie)).json()).toEqual({
      permissions: childDefaults,
    });
    expect(permissionEntries()).toEqual([]);
  });

  it("needs a sign-in", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const read = await family.app.inject({ method: "GET", url: urlOf(admin.member.id) });
    expectProblem(read, 401, problemTypes.signInRequired);
    const set = await family.app.inject({
      method: "PUT",
      url: urlOf(admin.member.id),
      headers: apiHeaders,
      payload: { permissions: { [FIXTURE_MODULE_KEY]: "none" } },
    });
    expectProblem(set, 401, problemTypes.signInRequired);
  });
});

describe("a changed permission", () => {
  it("applies to the member's next request at once: none hides the module, view refuses an edit", async () => {
    const parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    expect((await get(fixtureRoutes.listNotes.path, child.cookie)).statusCode).toBe(200);

    await put(child.member.id, parent.cookie, { [FIXTURE_MODULE_KEY]: "none" });

    const modules = await get("/api/v1/modules", child.cookie);
    expect(modules.json()).toEqual({
      modules: [
        { key: SHOPPING_LIST_MODULE_KEY, on: true, requires: [], permission: "edit" },
        { key: CALENDAR_MODULE_KEY, on: true, requires: [], permission: "view" },
        { key: CHAT_MODULE_KEY, on: true, requires: [], permission: "edit" },
        { key: TASKS_MODULE_KEY, on: true, requires: [], permission: "view" },
        { key: REWARDS_MODULE_KEY, on: true, requires: [TASKS_MODULE_KEY], permission: "view" },
        { key: NOTES_MODULE_KEY, on: true, requires: [], permission: "edit" },
        { key: LOCATION_MODULE_KEY, on: true, requires: [], permission: "edit" },
        { key: DOCUMENTS_MODULE_KEY, on: true, requires: [], permission: "view" },
        { key: WEBHOOKS_MODULE_KEY, on: true, requires: [], permission: "none" },
        { key: FIXTURE_MODULE_KEY, on: true, requires: [], permission: "none" },
      ],
    });
    expectProblem(
      await get(fixtureRoutes.listNotes.path, child.cookie),
      403,
      problemTypes.modulePermissionTooLow,
    );

    await put(child.member.id, parent.cookie, { [FIXTURE_MODULE_KEY]: "view" });

    expect((await get(fixtureRoutes.listNotes.path, child.cookie)).statusCode).toBe(200);
    expectProblem(await addNote(child.cookie), 403, problemTypes.modulePermissionTooLow);

    await put(child.member.id, parent.cookie, { [FIXTURE_MODULE_KEY]: "edit" });

    expect((await addNote(child.cookie)).statusCode).toBe(201);
  });
});
