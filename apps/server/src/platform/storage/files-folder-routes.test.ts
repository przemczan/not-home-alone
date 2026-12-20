import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  FOLDER_SUGGESTIONS_MAX,
  problemMediaType,
  problemTypes,
  type ProblemType,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditEntries, TEST_USER_AGENT } from "../../../test/support/audit.ts";
import { makeFamily, type Family } from "../../../test/support/members.ts";
import { apiHeaders } from "../../test-support/test-app.ts";
import { readFilesFolderState } from "./files-folder-state.ts";

const url = "/api/v1/settings/files/folder";
const suggestionsUrl = `${url}/suggestions`;

const families: Family[] = [];
/** Holds the folders a test chooses, outside the family's data folder. */
let base: string;

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), "nothomealone-files-folder-routes-")));
});

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
  await rm(base, { recursive: true, force: true });
});

async function fixture(): Promise<Family> {
  const family = await makeFamily();
  families.push(family);
  return family;
}

function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

async function request(
  family: Family,
  method: "GET" | "PUT" | "DELETE",
  cookie: string,
  payload?: Record<string, unknown>,
): Promise<InjectResponse> {
  return family.app.inject({
    method,
    url,
    headers: { ...apiHeaders, cookie, "user-agent": TEST_USER_AGENT },
    ...(payload === undefined ? {} : { payload }),
  });
}

async function suggestions(family: Family, cookie: string, path: string): Promise<InjectResponse> {
  return family.app.inject({
    method: "GET",
    url: suggestionsUrl,
    query: { path },
    headers: { ...apiHeaders, cookie },
  });
}

async function emptyFolder(name: string, ...entries: string[]): Promise<string> {
  const folder = join(base, name);
  await mkdir(folder, { recursive: true });
  for (const entry of entries) await writeFile(join(folder, entry), "");
  return folder;
}

describe("GET /api/v1/settings/files/folder", () => {
  it("answers an admin the data folder in use and nothing pending", async () => {
    const family = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    const response = await request(family, "GET", admin.cookie);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({
      inUse: family.dataDir,
      isDataFolder: true,
      wanted: null,
      accessNeeded: false,
      problem: null,
      freeSpaceBytes: expect.any(Number),
      installMethod: expect.any(String),
    });
  });
});

describe("PUT /api/v1/settings/files/folder", () => {
  it("keeps the folder for the next start and records the change", async () => {
    const family = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const folder = await emptyFolder("disk");

    const response = await request(family, "PUT", admin.cookie, { folder });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({
      inUse: family.dataDir,
      wanted: folder,
      accessNeeded: false,
    });
    expect(readFilesFolderState(join(family.dataDir, "files-folder.json")).wanted?.folder).toBe(
      folder,
    );
    expect((await request(family, "GET", admin.cookie)).json()).toMatchObject({ wanted: folder });
    expect(auditEntries(family, "settings.changed")).toEqual([
      {
        id: expect.any(String),
        type: "settings.changed",
        details: {
          setting: "files-folder",
          before: { folder: family.dataDir },
          after: { folder },
        },
        at: family.clock.now().toISOString(),
        actor: { kind: "member", memberId: admin.member.id },
        targetMemberId: null,
        outcome: "succeeded",
        ip: expect.any(String),
        userAgent: TEST_USER_AGENT,
      },
    ]);
  });

  it("answers files-folder-refused with the reasons, changing and recording nothing", async () => {
    const family = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const folder = await emptyFolder("full", "holiday.jpg");

    const response = await request(family, "PUT", admin.cookie, { folder });

    expectProblem(response, 422, problemTypes.filesFolderRefused);
    expect(response.json()).toMatchObject({ reasons: ["not-empty"] });
    expect((await request(family, "GET", admin.cookie)).json()).toMatchObject({ wanted: null });
    expect(auditEntries(family, "settings.changed")).toEqual([]);
  });

  it("answers files-folder-refused for a path that isn't absolute", async () => {
    const family = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    const response = await request(family, "PUT", admin.cookie, { folder: "srv/files" });

    expectProblem(response, 422, problemTypes.filesFolderRefused);
    expect(response.json()).toMatchObject({ reasons: ["not-absolute"] });
  });
});

describe("DELETE /api/v1/settings/files/folder", () => {
  it("cancels a pending move and records the change", async () => {
    const family = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const folder = await emptyFolder("disk");
    await request(family, "PUT", admin.cookie, { folder });

    const response = await request(family, "DELETE", admin.cookie);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({ inUse: family.dataDir, wanted: null });
    expect(auditEntries(family, "settings.changed").map((entry) => entry.details)).toEqual([
      { setting: "files-folder", before: { folder: family.dataDir }, after: { folder } },
      { setting: "files-folder", before: { folder }, after: { folder: family.dataDir } },
    ]);
  });

  it("records nothing when nothing was pending", async () => {
    const family = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    expect((await request(family, "DELETE", admin.cookie)).statusCode).toBe(200);
    expect(auditEntries(family, "settings.changed")).toEqual([]);
  });
});

describe("GET /api/v1/settings/files/folder/suggestions", () => {
  it("answers the subfolders' names only, sorted", async () => {
    const family = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await emptyFolder("photos");
    await emptyFolder("Archive");
    await emptyFolder(".hidden");
    await writeFile(join(base, "notes.txt"), "");

    const response = await suggestions(family, admin.cookie, `${base}/`);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({
      path: `${base}/`,
      folders: ["Archive", "photos"],
      truncated: false,
    });
  });

  it("answers no folders for a folder that doesn't exist", async () => {
    const family = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const missing = join(base, "nowhere");

    const response = await suggestions(family, admin.cookie, `${missing}/pho`);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ path: `${missing}/`, folders: [], truncated: false });
  });

  it(`answers at most ${String(FOLDER_SUGGESTIONS_MAX)} folders, saying there are more`, async () => {
    const family = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const names = Array.from(
      { length: FOLDER_SUGGESTIONS_MAX + 1 },
      (_, index) => `folder-${String(index).padStart(3, "0")}`,
    );
    for (const name of names) await mkdir(join(base, name));

    const response = await suggestions(family, admin.cookie, `${base}/`);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({
      path: `${base}/`,
      folders: names.slice(0, FOLDER_SUGGESTIONS_MAX),
      truncated: true,
    });
  });
});

describe("who may read and change the files folder", () => {
  it("refuses a signed-out caller on every route", async () => {
    const family = await fixture();
    const headers = apiHeaders;
    for (const method of ["GET", "PUT", "DELETE"] as const) {
      expectProblem(
        await family.app.inject({
          method,
          url,
          headers,
          ...(method === "PUT" ? { payload: { folder: base } } : {}),
        }),
        401,
        problemTypes.signInRequired,
      );
    }
    expectProblem(
      await family.app.inject({
        method: "GET",
        url: suggestionsUrl,
        query: { path: "/" },
        headers,
      }),
      401,
      problemTypes.signInRequired,
    );
  });

  it.each([
    ["a parent who isn't an admin", "parent"],
    ["a child", "child"],
  ] as const)("refuses %s on every route", async (_case, role) => {
    const family = await fixture();
    const member = await family.makeSignedInMember({ role });
    const folder = await emptyFolder("disk");

    expectProblem(await request(family, "GET", member.cookie), 403, problemTypes.forbidden);
    expectProblem(
      await request(family, "PUT", member.cookie, { folder }),
      403,
      problemTypes.forbidden,
    );
    expectProblem(await request(family, "DELETE", member.cookie), 403, problemTypes.forbidden);
    expectProblem(await suggestions(family, member.cookie, "/"), 403, problemTypes.forbidden);
    expect(readFilesFolderState(join(family.dataDir, "files-folder.json")).wanted).toBeNull();
  });

  it("refuses a change from an admin without a recent sign-in, but answers reads", async () => {
    const family = await fixture();
    const admin = await family.makeSignedInMember({
      role: "parent",
      isAdmin: true,
      recent: false,
    });
    const folder = await emptyFolder("disk");

    expectProblem(
      await request(family, "PUT", admin.cookie, { folder }),
      403,
      problemTypes.recentSignInRequired,
    );
    expectProblem(
      await request(family, "DELETE", admin.cookie),
      403,
      problemTypes.recentSignInRequired,
    );
    expect((await request(family, "GET", admin.cookie)).statusCode).toBe(200);
    expect((await suggestions(family, admin.cookie, "/")).statusCode).toBe(200);
  });
});
