import type { CreatedInvitation } from "@nothomealone/contracts";
import type { LightMyRequestResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fixtureModule } from "../../../../../test/fixture-module/index.ts";
import {
  makeFamily,
  setupTokenOf,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../../modules.ts";
import type { ModuleDefinition } from "../../../../platform/modules/index.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";

/** What the module's hooks heard, and whether the profiles hook throws. */
interface Hooks {
  /** Each `memberProfilesChanged` call's member ids, with whether each was a member in its transaction. */
  readonly profiles: { readonly memberIds: readonly string[]; readonly present: boolean[] }[];
  /** Each `memberTimeZonesChanged` call's member ids. */
  readonly zones: (readonly string[])[];
  failing: boolean;
}

let family: Family;
let hooks: Hooks;

beforeEach(async () => {
  const heard: Hooks = { profiles: [], zones: [], failing: false };
  const recording: ModuleDefinition = {
    ...fixtureModule(),
    memberProfilesChanged: ({ familyId, memberIds }) => {
      // Read through the family's own connection: the transaction of the change is open on it.
      const present = memberIds.map(
        (memberId) =>
          family.database.sqlite
            .prepare("SELECT 1 FROM members WHERE family_id = ? AND id = ?")
            .get(familyId, memberId) !== undefined,
      );
      heard.profiles.push({ memberIds, present });
      if (heard.failing) throw new Error("Re-syncing the fixture's birthday reminders failed");
    },
    memberTimeZonesChanged: ({ memberIds }) => {
      heard.zones.push(memberIds);
    },
  };
  hooks = heard;
  family = await makeFamily({ modules: [...instanceModules, recording] });
});
afterEach(async () => {
  await family.close();
});

function request(
  method: "GET" | "POST" | "PATCH",
  url: string,
  options: { readonly cookie?: string; readonly payload?: object } = {},
): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method,
    url,
    headers: { ...apiHeaders, ...(options.cookie === undefined ? {} : { cookie: options.cookie }) },
    remoteAddress: family.nextAddress(),
    ...(options.payload === undefined ? {} : { payload: options.payload }),
  });
}

function changeProfile(
  member: SignedInTestMember,
  payload: object,
): Promise<LightMyRequestResponse> {
  return request("PATCH", "/api/v1/account/profile", { cookie: member.cookie, payload });
}

async function listMemberIds(admin: SignedInTestMember): Promise<string[]> {
  const response = await request("GET", "/api/v1/members", { cookie: admin.cookie });
  expect(response.statusCode, response.body).toBe(200);
  return response.json<{ members: { id: string }[] }>().members.map((member) => member.id);
}

async function invitationToken(admin: SignedInTestMember): Promise<string> {
  const response = await request("POST", "/api/v1/invitations", {
    cookie: admin.cookie,
    payload: { role: "child" },
  });
  expect(response.statusCode, response.body).toBe(201);
  return setupTokenOf(response.json<CreatedInvitation>().url);
}

function accept(token: string): Promise<LightMyRequestResponse> {
  return request("POST", "/api/v1/invitations/accept", {
    payload: {
      token,
      username: "joiner",
      displayName: "Joiner",
      password: "the joiner's own pass phrase",
    },
  });
}

describe("memberProfilesChanged when a member is added", () => {
  it("is told of the first admin, in the set-up's transaction", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    expect(hooks.profiles).toEqual([{ memberIds: [admin.member.id], present: [true] }]);
  });

  it("is told of a member an admin adds, in the addition's transaction", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    hooks.profiles.length = 0;

    const child = await family.makeSignedInMember({ role: "child" });

    // Setting the added member's password later tells nobody: they joined when added.
    expect(hooks.profiles).toEqual([{ memberIds: [child.member.id], present: [true] }]);
  });

  it("is told of a member who accepts an invitation, in the joining's transaction", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const token = await invitationToken(admin);
    hooks.profiles.length = 0;

    const joined = await accept(token);

    expect(joined.statusCode, joined.body).toBe(200);
    const joinerId = joined.json<{ member: { id: string } }>().member.id;
    expect(hooks.profiles).toEqual([{ memberIds: [joinerId], present: [true] }]);
  });

  it("leaves the member out when the hook fails", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const token = await invitationToken(admin);
    const before = await listMemberIds(admin);
    hooks.failing = true;

    const added = await request("POST", "/api/v1/members", {
      cookie: admin.cookie,
      payload: { username: "kid", displayName: "Kid", role: "child" },
    });
    const joined = await accept(token);

    expect(added.statusCode).toBe(500);
    expect(joined.statusCode).toBe(500);
    expect(await listMemberIds(admin)).toEqual(before);
  });
});

describe("memberProfilesChanged when a profile changes", () => {
  let parent: SignedInTestMember;

  beforeEach(async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    parent = await family.makeSignedInMember({ role: "parent" });
    hooks.profiles.length = 0;
  });

  it("is told when the birthday is set, changed in any part, or removed", async () => {
    for (const birthday of [
      { day: 14, month: 7, year: 2016 },
      { day: 15, month: 7, year: 2016 },
      { day: 15, month: 8, year: 2016 },
      { day: 15, month: 8, year: 2015 },
      { day: 15, month: 8 },
      null,
    ]) {
      const response = await changeProfile(parent, { birthday });
      expect(response.statusCode, response.body).toBe(200);
    }

    expect(hooks.profiles).toHaveLength(6);
    for (const call of hooks.profiles) expect(call.memberIds).toEqual([parent.member.id]);
  });

  it("isn't told of the same birthday again, or of other fields", async () => {
    await changeProfile(parent, { birthday: { day: 14, month: 7 } });
    hooks.profiles.length = 0;

    for (const payload of [
      { birthday: { day: 14, month: 7 } },
      { displayName: "Dad" },
      { username: "dad" },
      { language: "en" },
      { timeZone: "UTC" },
    ]) {
      const response = await changeProfile(parent, payload);
      expect(response.statusCode, response.body).toBe(200);
    }

    expect(hooks.profiles).toEqual([]);
    // The zone has its own hook, apart from this one.
    expect(hooks.zones).toEqual([[parent.member.id]]);
  });

  it("is told once of a birthday changed with other fields", async () => {
    const response = await changeProfile(parent, {
      displayName: "Dad",
      birthday: { day: 1, month: 1 },
    });

    expect(response.statusCode, response.body).toBe(200);
    expect(hooks.profiles).toEqual([{ memberIds: [parent.member.id], present: [true] }]);
  });

  it("leaves the birthday as it was when the hook fails", async () => {
    await changeProfile(parent, { birthday: { day: 14, month: 7 } });
    hooks.failing = true;

    expect((await changeProfile(parent, { birthday: { day: 1, month: 1 } })).statusCode).toBe(500);

    const profile = await request("GET", "/api/v1/account/profile", { cookie: parent.cookie });
    expect(profile.json()).toMatchObject({ birthday: { day: 14, month: 7 } });
  });
});
