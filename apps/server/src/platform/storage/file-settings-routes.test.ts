import {
  GIB,
  MIB,
  problemMediaType,
  problemTypes,
  type ProblemType,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { FIXTURE_MODULE_KEY, fixtureModule } from "../../../test/fixture-module/index.ts";
import { auditEntries, TEST_USER_AGENT } from "../../../test/support/audit.ts";
import { makeFamily, type Family } from "../../../test/support/members.ts";
import { modules as instanceModules } from "../../modules.ts";
import type { MemberStorageUse } from "../modules/index.ts";
import { apiHeaders } from "../../test-support/test-app.ts";
import { DEFAULT_FILE_SETTINGS, FileSettings } from "./file-settings.ts";
import type { FreeSpace } from "./free-space.ts";

const url = "/api/v1/settings/files";

/** Free space a test sets, or a failure to read it. */
class FakeFreeSpace implements FreeSpace {
  bytes = 37 * GIB;
  unreadable = false;

  async availableBytes(): Promise<number> {
    if (this.unreadable) throw new Error("statfs failed");
    return this.bytes;
  }
}

interface Fixture {
  readonly family: Family;
  readonly freeSpace: FakeFreeSpace;
}

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

async function fixture(): Promise<Fixture> {
  const freeSpace = new FakeFreeSpace();
  const family = await makeFamily({ freeSpace });
  families.push(family);
  return { family, freeSpace };
}

function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

async function getSettings(family: Family, cookie?: string): Promise<InjectResponse> {
  return family.app.inject({
    method: "GET",
    url,
    headers: { ...apiHeaders, ...(cookie === undefined ? {} : { cookie }) },
  });
}

async function putSettings(
  family: Family,
  payload: Record<string, unknown>,
  cookie?: string,
): Promise<InjectResponse> {
  return family.app.inject({
    method: "PUT",
    url,
    headers: { ...apiHeaders, ...(cookie === undefined ? {} : { cookie }) },
    payload,
  });
}

/**
 * A family whose fixture module stores files, as `use` says for each member, beside the instance's
 * own modules.
 */
async function storageUseFixture(use: MemberStorageUse[]): Promise<Family> {
  const family = await makeFamily({
    modules: [
      ...instanceModules,
      { ...fixtureModule(), files: { owns: () => false, storageUse: () => use } },
    ],
  });
  families.push(family);
  return family;
}

async function getStorageUse(family: Family, cookie: string): Promise<InjectResponse> {
  return family.app.inject({
    method: "GET",
    url: `${url}/storage-use`,
    headers: { ...apiHeaders, cookie },
  });
}

const validChange = { sizeLimitBytes: 250 * MIB, freeSpaceReserveBytes: 4 * GIB };

describe("GET /api/v1/settings/files", () => {
  it("answers an admin the defaults and the volume's free space", async () => {
    const { family } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    const response = await getSettings(family, admin.cookie);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ ...DEFAULT_FILE_SETTINGS, freeSpaceBytes: 37 * GIB });
  });

  it("answers null free space when it can't be read", async () => {
    const { family, freeSpace } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    freeSpace.unreadable = true;

    const response = await getSettings(family, admin.cookie);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ ...DEFAULT_FILE_SETTINGS, freeSpaceBytes: null });
  });
});

describe("who may read and change the file settings", () => {
  it("refuses a signed-out caller on both routes", async () => {
    const { family } = await fixture();
    expectProblem(await getSettings(family), 401, problemTypes.signInRequired);
    expectProblem(await putSettings(family, validChange), 401, problemTypes.signInRequired);
  });

  it.each([
    ["a parent who isn't an admin", "parent"],
    ["a child", "child"],
  ] as const)("refuses %s", async (_case, role) => {
    const { family } = await fixture();
    const member = await family.makeSignedInMember({ role });
    expectProblem(await getSettings(family, member.cookie), 403, problemTypes.forbidden);
    expectProblem(
      await putSettings(family, validChange, member.cookie),
      403,
      problemTypes.forbidden,
    );
  });

  it("refuses a change from an admin without a recent sign-in", async () => {
    const { family } = await fixture();
    const admin = await family.makeSignedInMember({
      role: "parent",
      isAdmin: true,
      recent: false,
    });
    expectProblem(
      await putSettings(family, validChange, admin.cookie),
      403,
      problemTypes.recentSignInRequired,
    );
  });
});

describe("PUT /api/v1/settings/files", () => {
  it.each([
    ["a size limit of 0", { ...validChange, sizeLimitBytes: 0 }],
    ["a negative reserve", { ...validChange, freeSpaceReserveBytes: -GIB }],
    ["a size limit that isn't a whole number", { ...validChange, sizeLimitBytes: 2.5 * MIB + 0.5 }],
    ["a size limit above 10 GB", { ...validChange, sizeLimitBytes: 10 * GIB + 1 }],
    ["a size limit under 1 MB", { ...validChange, sizeLimitBytes: MIB - 1 }],
    ["a reserve under 512 MB", { ...validChange, freeSpaceReserveBytes: 512 * MIB - 1 }],
    ["a reserve above 1 TB", { ...validChange, freeSpaceReserveBytes: 1024 * GIB + 1 }],
    ["a missing reserve", { sizeLimitBytes: validChange.sizeLimitBytes }],
    ["an extra field", { ...validChange, freeSpaceBytes: 0 }],
    ["a size limit given as text", { ...validChange, sizeLimitBytes: "262144000" }],
  ])("answers validation-failed for %s and changes nothing", async (_case, payload) => {
    const { family } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    expectProblem(
      await putSettings(family, payload, admin.cookie),
      400,
      problemTypes.validationFailed,
    );
    expect((await getSettings(family, admin.cookie)).json()).toMatchObject(DEFAULT_FILE_SETTINGS);
  });

  it("accepts the bounds themselves", async () => {
    const { family } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    for (const change of [
      { sizeLimitBytes: MIB, freeSpaceReserveBytes: 512 * MIB },
      { sizeLimitBytes: 10 * GIB, freeSpaceReserveBytes: 1024 * GIB },
    ]) {
      const response = await putSettings(family, change, admin.cookie);
      expect(response.statusCode, response.body).toBe(200);
    }
  });

  it("changes both values for the next upload at once", async () => {
    const { family } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const settings = new FileSettings({
      db: family.database.db,
      familyId: family.familyId,
      clock: family.clock,
    });

    const response = await putSettings(family, validChange, admin.cookie);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ ...validChange, freeSpaceBytes: 37 * GIB });
    expect(settings.current()).toEqual(validChange);
    expect((await getSettings(family, admin.cookie)).json()).toEqual({
      ...validChange,
      freeSpaceBytes: 37 * GIB,
    });
  });

  it("records a change in the audit log with the values before and after", async () => {
    const { family } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    const response = await family.app.inject({
      method: "PUT",
      url,
      headers: { ...apiHeaders, cookie: admin.cookie, "user-agent": TEST_USER_AGENT },
      remoteAddress: "203.0.113.60",
      payload: validChange,
    });

    expect(response.statusCode, response.body).toBe(200);
    expect(auditEntries(family, "settings.changed")).toEqual([
      {
        id: expect.any(String),
        type: "settings.changed",
        details: { setting: "files", before: DEFAULT_FILE_SETTINGS, after: validChange },
        at: family.clock.now().toISOString(),
        actor: { kind: "member", memberId: admin.member.id },
        targetMemberId: null,
        outcome: "succeeded",
        ip: "203.0.113.60",
        userAgent: TEST_USER_AGENT,
      },
    ]);
  });

  it("records nothing when the same values are saved again, or a change is refused", async () => {
    const { family } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });

    await putSettings(family, validChange, admin.cookie);
    await putSettings(family, validChange, admin.cookie);
    await putSettings(family, { ...validChange, sizeLimitBytes: 0 }, admin.cookie);
    await putSettings(family, { ...validChange, sizeLimitBytes: 2 * MIB }, parent.cookie);

    expect(auditEntries(family, "settings.changed")).toHaveLength(1);
  });
});

describe("GET /api/v1/settings/files/storage-use", () => {
  it("answers an admin every module that stores files, a switched-off one too, largest first", async () => {
    const use: MemberStorageUse[] = [];
    const family = await storageUseFixture(use);
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    use.push(
      { memberId: child.member.id, bytes: 10, fileCount: 1 },
      { memberId: admin.member.id, bytes: 300, fileCount: 2 },
    );
    const switched = await family.app.inject({
      method: "PUT",
      url: `/api/v1/modules/${FIXTURE_MODULE_KEY}/switch`,
      headers: { ...apiHeaders, cookie: admin.cookie },
      payload: { on: false },
    });
    expect(switched.statusCode, switched.body).toBe(200);

    const response = await getStorageUse(family, admin.cookie);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({
      modules: [
        {
          key: FIXTURE_MODULE_KEY,
          totalBytes: 310,
          members: [
            { memberId: admin.member.id, bytes: 300, fileCount: 2 },
            { memberId: child.member.id, bytes: 10, fileCount: 1 },
          ],
        },
        // Chat and Documents store files too, and have none yet.
        { key: "chat", totalBytes: 0, members: [] },
        { key: "documents", totalBytes: 0, members: [] },
      ],
    });
  });

  it.each([
    ["a parent who isn't an admin", "parent"],
    ["a child", "child"],
  ] as const)("refuses %s", async (_case, role) => {
    const family = await storageUseFixture([]);
    const member = await family.makeSignedInMember({ role });
    expectProblem(await getStorageUse(family, member.cookie), 403, problemTypes.forbidden);
  });
});
