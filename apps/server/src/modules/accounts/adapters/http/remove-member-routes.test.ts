import { existsSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import {
  problemMediaType,
  problemTypes,
  type Member,
  type ProblemType,
  type SsoProvider,
  type SsoProvidersSettings,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FIXTURE_MODULE_KEY, fixtureModule } from "../../../../../test/fixture-module/index.ts";
import { auditEntries, TEST_USER_AGENT } from "../../../../../test/support/audit.ts";
import {
  makeFamily,
  MEMBER_PASSWORD,
  sessionCookieHeader,
  sessionTokenOf,
  setupTokenOf,
  type Family,
  type FamilyOptions,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../../modules.ts";
import {
  SESSION_COOKIE,
  SSO_FLOW_COOKIE,
  WEBAUTHN_COOKIE,
} from "../../../../platform/http/session-cookie.ts";
import {
  noFilesToRemove,
  type DataRemoved,
  type MemberRemovedContext,
  type ModuleDefinition,
} from "../../../../platform/modules/index.ts";
import type { FileStorage } from "../../../../platform/storage/file-storage.ts";
import { UploadRecords } from "../../../../platform/storage/uploads/upload-records.ts";
import { fakeRegistration } from "../../../../test-support/fake-passkey-verifier.ts";
import { FakeSsoProtocol } from "../../../../test-support/fake-sso-protocol.ts";
import {
  apiHeaders,
  migratedDatabase,
  temporaryFileStorage,
} from "../../../../test-support/test-app.ts";

/** Longer ago than a sign-in counts as recent (10 minutes). */
const STALE_MINUTES = 11;

let fake: FakeSsoProtocol;
let family: Family;
/** What a test opened besides its family, closed after it. */
const cleanups: (() => Promise<void>)[] = [];

beforeEach(async () => {
  fake = new FakeSsoProtocol();
  family = await makeFamily({ ssoProtocol: fake });
});
afterEach(async () => {
  await family.close();
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});

async function useFamily(options: FamilyOptions): Promise<void> {
  await family.close();
  family = await makeFamily(options);
}

function get(url: string, cookie?: string): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method: "GET",
    url,
    headers: cookie === undefined ? {} : { cookie },
  });
}

function send(
  method: "POST" | "PUT" | "DELETE",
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
    remoteAddress: family.nextAddress(),
    ...(options.payload === undefined ? {} : { payload: options.payload }),
  });
}

function expectProblem(response: LightMyRequestResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json()).toMatchObject({ type, status });
}

function remove(member: SignedInTestMember, targetId: string): Promise<LightMyRequestResponse> {
  return send("DELETE", `/api/v1/members/${targetId}`, { cookie: member.cookie });
}

function leave(member: SignedInTestMember): Promise<LightMyRequestResponse> {
  return send("DELETE", "/api/v1/account", { cookie: member.cookie });
}

function signIn(username: string, password = MEMBER_PASSWORD): Promise<LightMyRequestResponse> {
  return send("POST", "/api/v1/session", { payload: { username, password } });
}

/** Signs `username` in once more, on another device; answers the session's cookie. */
async function signInAgain(username: string): Promise<string> {
  const response = await signIn(username);
  expect(response.statusCode, response.body).toBe(200);
  return sessionCookieHeader(sessionTokenOf(response) ?? "");
}

async function signedIn(cookie: string): Promise<boolean> {
  return (await get("/api/v1/session", cookie)).json<{ signedIn: boolean }>().signedIn;
}

function sessionIdsOf(memberId: string): string[] {
  return family.database.sqlite
    .prepare<[string], { id: string }>("SELECT id FROM sessions WHERE member_id = ?")
    .all(memberId)
    .map((row) => row.id);
}

/** Every session that ends from now on, as the live-updates hook hears of it. */
function endedSessions(): string[] {
  const ended: string[] = [];
  family.sessionEnded.onSessionEnded((id) => ended.push(id));
  return ended;
}

function sqlCount(sql: string, ...values: string[]): number {
  return family.database.sqlite.prepare<string[], { n: number }>(sql).get(...values)?.n ?? 0;
}

function removedEntries(): unknown[] {
  return auditEntries(family, "member.removed");
}

async function membersSeenBy(member: SignedInTestMember): Promise<Member[]> {
  const response = await get("/api/v1/members", member.cookie);
  expect(response.statusCode, response.body).toBe(200);
  return response.json<{ members: Member[] }>().members;
}

/** A member of another family on the same instance, as the database holds them. */
function strangerId(): string {
  const id = crypto.randomUUID();
  family.database.sqlite.exec("INSERT INTO families (id, created_at) VALUES ('other-family', 0)");
  family.database.sqlite
    .prepare(
      "INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour) VALUES (?, 'other-family', 'stranger', 'Stranger', 'child', 0, 0, 'red')",
    )
    .run(id);
  return id;
}

describe("who may remove a member", () => {
  it("refuses a Child, whoever they remove, changing nothing", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    const otherChild = await family.makeSignedInMember({ role: "child" });
    const parent = await family.makeSignedInMember({ role: "parent" });

    for (const target of [otherChild, parent, admin, child]) {
      expectProblem(await remove(child, target.member.id), 403, problemTypes.forbidden);
    }
    // A Child learns nothing of who is in the family.
    expectProblem(await remove(child, crypto.randomUUID()), 403, problemTypes.forbidden);
    expect(removedEntries()).toEqual([]);
    for (const target of [otherChild, parent, admin, child]) {
      expect(await signedIn(target.cookie)).toBe(true);
    }
  });

  it("refuses a Parent who isn't an admin removing another Parent or an admin", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const otherParent = await family.makeSignedInMember({ role: "parent" });

    for (const target of [otherParent, admin]) {
      expectProblem(await remove(parent, target.member.id), 403, problemTypes.forbidden);
      expect(await signedIn(target.cookie)).toBe(true);
    }
    expect(removedEntries()).toEqual([]);
  });

  it("refuses anyone removing themselves through the member's route", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });

    for (const member of [admin, parent, child]) {
      expectProblem(await remove(member, member.member.id), 403, problemTypes.forbidden);
      expect(await signedIn(member.cookie)).toBe(true);
    }
    expect(removedEntries()).toEqual([]);
  });

  it("answers 404 for a member the family doesn't have, of another family or removed already", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    expect((await remove(admin, child.member.id)).statusCode).toBe(204);
    const stranger = strangerId();

    for (const id of [crypto.randomUUID(), stranger, child.member.id]) {
      expectProblem(await remove(admin, id), 404, problemTypes.notFound);
    }
    expect(
      sqlCount("SELECT count(*) AS n FROM members WHERE id = ? AND removed_at IS NULL", stranger),
    ).toBe(1);
    expect(removedEntries()).toHaveLength(1);
  });

  it("needs a recent sign-in on both routes, changing nothing", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    family.clock.advance({ minutes: STALE_MINUTES });

    expectProblem(await remove(admin, child.member.id), 403, problemTypes.recentSignInRequired);
    expectProblem(await remove(parent, child.member.id), 403, problemTypes.recentSignInRequired);
    expectProblem(await leave(parent), 403, problemTypes.recentSignInRequired);
    expect(removedEntries()).toEqual([]);
    expect(await signedIn(child.cookie)).toBe(true);
    expect(await signedIn(parent.cookie)).toBe(true);
  });

  it("needs a sign-in on both routes", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    expectProblem(
      await send("DELETE", `/api/v1/members/${admin.member.id}`),
      401,
      problemTypes.signInRequired,
    );
    expectProblem(await send("DELETE", "/api/v1/account"), 401, problemTypes.signInRequired);
  });
});

describe("DELETE /api/v1/members/:memberId", () => {
  it("lets a Parent remove a Child: their sessions end, recorded once as by a manager", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const kid = await family.makeSignedInMember({ role: "child", username: "kid" });
    const other = await signInAgain("kid");
    const kidsSessions = sessionIdsOf(kid.member.id);
    expect(kidsSessions).toHaveLength(2);
    const earlier = auditEntries(family).filter((entry) => entry.targetMemberId === kid.member.id);
    expect(earlier.length).toBeGreaterThan(0);
    const ended = endedSessions();

    const response = await remove(parent, kid.member.id);

    expect(response.statusCode, response.body).toBe(204);
    expect(response.body).toBe("");
    expect(ended.toSorted()).toEqual(kidsSessions.toSorted());
    expect(sessionIdsOf(kid.member.id)).toEqual([]);
    expect(await signedIn(kid.cookie)).toBe(false);
    expect(await signedIn(other)).toBe(false);
    expectProblem(await get("/api/v1/members", kid.cookie), 401, problemTypes.signInRequired);

    expect(removedEntries()).toEqual([
      expect.objectContaining({
        type: "member.removed",
        details: { by: "manager", sessionsEnded: 2, filesRemoved: 0 },
        actor: { kind: "member", memberId: parent.member.id },
        targetMemberId: kid.member.id,
        outcome: "succeeded",
      }),
    ]);
    const after = auditEntries(family).filter((entry) => entry.targetMemberId === kid.member.id);
    expect(after).toEqual([...earlier, expect.objectContaining({ type: "member.removed" })]);
  });

  it("lets an admin remove a Parent and another admin", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const otherAdmin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });

    expect((await remove(admin, parent.member.id)).statusCode).toBe(204);
    expect((await remove(admin, otherAdmin.member.id)).statusCode).toBe(204);

    expect(await signedIn(parent.cookie)).toBe(false);
    expect(await signedIn(otherAdmin.cookie)).toBe(false);
    expect(await signedIn(admin.cookie)).toBe(true);
    expect(
      auditEntries(family, "member.removed").map((entry) => [
        entry.actor,
        entry.targetMemberId,
        entry.details,
      ]),
    ).toEqual([
      [
        { kind: "member", memberId: admin.member.id },
        parent.member.id,
        expect.objectContaining({ by: "manager" }),
      ],
      [
        { kind: "member", memberId: admin.member.id },
        otherAdmin.member.id,
        expect.objectContaining({ by: "manager" }),
      ],
    ]);
    // The remaining admin is the family's last: they can't leave now.
    expectProblem(await leave(admin), 409, problemTypes.lastAdmin);
  });

  it("keeps the member's display name and colour in the list, marked removed, and answers 404 for their profile", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const kid = await family.makeSignedInMember({ role: "child", displayName: "Kiddo" });
    const before = (await membersSeenBy(admin)).find((member) => member.id === kid.member.id);
    expect(before).toBeDefined();

    expect((await remove(admin, kid.member.id)).statusCode).toBe(204);

    const listed = (await membersSeenBy(admin)).find((member) => member.id === kid.member.id);
    expect(listed).toMatchObject({
      id: kid.member.id,
      displayName: "Kiddo",
      colour: before?.colour,
      role: "child",
      isAdmin: false,
      state: "removed",
      avatarUrl: null,
      birthday: null,
    });
    expectProblem(
      await get(`/api/v1/members/${kid.member.id}/profile`, admin.cookie),
      404,
      problemTypes.notFound,
    );
  });

  it("frees the username: signing in with it fails like an unknown username, and a new member may take it", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const kid = await family.makeSignedInMember({ role: "child", username: "kid" });

    expect((await remove(admin, kid.member.id)).statusCode).toBe(204);

    const removedSignIn = await signIn("kid");
    const unknownSignIn = await signIn("nobody-here");
    expectProblem(removedSignIn, 401, problemTypes.signInFailed);
    expect(removedSignIn.statusCode).toBe(unknownSignIn.statusCode);
    expect(removedSignIn.json()).toEqual(unknownSignIn.json());
    expect(sessionTokenOf(removedSignIn)).toBeUndefined();

    const added = await send("POST", "/api/v1/members", {
      cookie: admin.cookie,
      payload: { username: "kid", displayName: "New kid", role: "child" },
    });
    expect(added.statusCode, added.body).toBe(201);
    const newKid = added.json<{ member: { id: string } }>().member;
    expect(newKid.id).not.toBe(kid.member.id);
    const members = await membersSeenBy(admin);
    expect(members.find((member) => member.id === kid.member.id)?.state).toBe("removed");
    expect(members.find((member) => member.id === newKid.id)?.state).toBe("setup-pending");
  });
});

/** Adds an SSO provider through Settings, as an admin does. */
async function addProvider(admin: SignedInTestMember): Promise<SsoProvider> {
  const settings = await get("/api/v1/settings/sso-providers", admin.cookie);
  const { newProviderId } = settings.json<SsoProvidersSettings>();
  const response = await send("POST", "/api/v1/settings/sso-providers", {
    cookie: admin.cookie,
    payload: {
      id: newProviderId,
      kind: "oidc",
      name: "Family ID",
      issuer: "https://id.example.org",
      clientId: "nothomealone",
      clientSecret: "the-client-secret-only-the-server-knows",
      enabled: true,
    },
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json<SsoProvider>();
}

/** Links an identity to the member through Account › Sign-in methods. */
async function linkSso(member: SignedInTestMember, providerId: string, subject: string) {
  const start = await send("POST", "/api/v1/account/sso-links/start", {
    cookie: member.cookie,
    payload: { providerId },
  });
  expect(start.statusCode, start.body).toBe(200);
  const flow = start.cookies.find((each) => each.name === SSO_FLOW_COOKIE);
  const query = fake.authorize(start.json<{ url: string }>().url, { subject });
  const callback = await family.app.inject({
    method: "GET",
    url: `/api/v1/sso/${providerId}/callback?${new URLSearchParams(query).toString()}`,
    headers: { cookie: `${SSO_FLOW_COOKIE}=${flow?.value ?? ""}` },
    remoteAddress: family.nextAddress(),
  });
  expect(callback.statusCode, callback.body).toBe(303);
  expect(callback.headers.location).toBe("/account/sign-in-methods");
}

async function addPasskey(member: SignedInTestMember, credentialId: string): Promise<void> {
  const options = await send("POST", "/api/v1/account/passkeys/options", {
    cookie: member.cookie,
  });
  expect(options.statusCode, options.body).toBe(200);
  const challenge = options.json<{ options: { challenge: string } }>().options.challenge;
  const webauthn = options.cookies.find((each) => each.name === WEBAUTHN_COOKIE);
  const added = await send("POST", "/api/v1/account/passkeys", {
    cookie: `${member.cookie}; ${WEBAUTHN_COOKIE}=${webauthn?.value ?? ""}`,
    payload: { response: fakeRegistration(credentialId, challenge), name: "Laptop" },
  });
  expect(added.statusCode, added.body).toBe(201);
}

describe("what ends with the member", () => {
  it("ends every sign-in method, set-up link and open invitation of theirs", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const otherAdmin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const id = otherAdmin.member.id;
    const provider = await addProvider(admin);
    await linkSso(otherAdmin, provider.id, "other-admin");
    await addPasskey(otherAdmin, "other-admin-key");
    // A set-up link for them, as when their password was reset, and an invitation they made.
    const link = await send("POST", `/api/v1/members/${id}/setup-link`, { cookie: admin.cookie });
    expect(link.statusCode, link.body).toBe(201);
    const invitation = await send("POST", "/api/v1/invitations", {
      cookie: otherAdmin.cookie,
      payload: { role: "child" },
    });
    expect(invitation.statusCode, invitation.body).toBe(201);
    const invitationToken = new URL(invitation.json<{ url: string }>().url).hash.slice(1);

    const byMember = (table: string): number =>
      sqlCount(`SELECT count(*) AS n FROM ${table} WHERE member_id = ?`, id);
    expect(byMember("second_factors")).toBe(2);
    expect(byMember("recovery_codes")).toBeGreaterThan(0);
    expect(byMember("sso_links")).toBe(1);
    // The used link they set up with, and the new one.
    expect(byMember("setup_links")).toBe(2);
    expect(
      sqlCount(
        "SELECT count(*) AS n FROM invitations WHERE created_by = ? AND revoked_at IS NULL",
        id,
      ),
    ).toBe(1);

    expect((await remove(admin, id)).statusCode).toBe(204);

    for (const table of [
      "second_factors",
      "recovery_codes",
      "sso_links",
      "setup_links",
      "sessions",
    ]) {
      expect(byMember(table), table).toBe(0);
    }
    expect(
      family.database.sqlite
        .prepare<[string], Record<string, unknown>>(
          "SELECT username, password_hash, is_admin, email, webauthn_user_id, avatar_file_id, removed_at FROM members WHERE id = ?",
        )
        .get(id),
    ).toEqual({
      username: `removed:${id}`,
      password_hash: null,
      is_admin: 0,
      email: null,
      webauthn_user_id: null,
      avatar_file_id: null,
      removed_at: family.clock.now().getTime(),
    });
    expect(
      sqlCount(
        "SELECT count(*) AS n FROM invitations WHERE created_by = ? AND revoked_at IS NOT NULL",
        id,
      ),
    ).toBe(1);
    expectProblem(
      await send("POST", "/api/v1/setup-links/inspect", {
        payload: { token: setupTokenOf(link.json<{ url: string }>().url) },
      }),
      400,
      problemTypes.setupLinkInvalid,
    );
    expectProblem(
      await send("POST", "/api/v1/invitations/inspect", { payload: { token: invitationToken } }),
      400,
      problemTypes.invitationInvalid,
    );
  });
});

describe("DELETE /api/v1/account", () => {
  it("lets a Parent who isn't an admin leave: their sessions end and the cookie is cleared", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent", username: "mum" });
    const other = await signInAgain("mum");
    const sessions = sessionIdsOf(parent.member.id);
    const ended = endedSessions();

    const response = await leave(parent);

    expect(response.statusCode, response.body).toBe(204);
    const cleared = response.cookies.find((cookie) => cookie.name === SESSION_COOKIE);
    expect(cleared).toMatchObject({ value: "", maxAge: 0, path: "/" });
    expect(ended.toSorted()).toEqual(sessions.toSorted());
    expect(await signedIn(parent.cookie)).toBe(false);
    expect(await signedIn(other)).toBe(false);
    expectProblem(await signIn("mum"), 401, problemTypes.signInFailed);
    expect(removedEntries()).toEqual([
      expect.objectContaining({
        details: { by: "self", sessionsEnded: 2, filesRemoved: 0 },
        actor: { kind: "member", memberId: parent.member.id },
        targetMemberId: parent.member.id,
        outcome: "succeeded",
      }),
    ]);
  });

  it("refuses a Child, changing nothing", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });

    const response = await leave(child);

    expectProblem(response, 403, problemTypes.forbidden);
    expect(response.cookies.find((cookie) => cookie.name === SESSION_COOKIE)).toBeUndefined();
    expect(await signedIn(child.cookie)).toBe(true);
    expect(removedEntries()).toEqual([]);
  });

  it("refuses the family's last admin, but lets one of two admins leave", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    expectProblem(await leave(admin), 409, problemTypes.lastAdmin);
    expect(await signedIn(admin.cookie)).toBe(true);
    expect(removedEntries()).toEqual([]);

    const otherAdmin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    expect((await leave(admin)).statusCode).toBe(204);
    expect(await signedIn(admin.cookie)).toBe(false);
    expect(await signedIn(otherAdmin.cookie)).toBe(true);
    expectProblem(await leave(otherAdmin), 409, problemTypes.lastAdmin);
    expect(removedEntries()).toHaveLength(1);
  });

  it("refuses the last enabled admin while another admin is disabled", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const otherAdmin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const disabled = await send("PUT", `/api/v1/members/${otherAdmin.member.id}/disabled`, {
      cookie: admin.cookie,
      payload: { disabled: true },
    });
    expect(disabled.statusCode, disabled.body).toBe(200);

    expectProblem(await leave(admin), 409, problemTypes.lastAdmin);
    expect(await signedIn(admin.cookie)).toBe(true);
    expect(removedEntries()).toEqual([]);
  });
});

/** What the modules' member-removed handlers saw, in the order they ran. */
interface HandlerCall {
  readonly module: string;
  readonly memberId: string;
  readonly inTransaction: boolean;
  /** Whether each file the handler names was still on disk while it ran. */
  readonly filesOnDisk: readonly boolean[];
}

interface ModulesFamily {
  readonly calls: HandlerCall[];
  /**
   * Whether the database was in a transaction at each call of the storage's `unlinkPending` since
   * the app started.
   */
  readonly unlinks: boolean[];
  readonly dataDir: string;
  /** What the fixture module's handler names for removal, and whether it throws. */
  readonly handlers: {
    fixtureFiles: string[];
    otherThrows: boolean;
  };
}

/**
 * A family whose app has the fixture module and a second test module besides the instance's own,
 * each recording its member-removed handler's calls; the fixture writes a row, so a test sees
 * whether it committed. Its file storage records when `unlinkPending` is called.
 */
async function useModulesFamily(): Promise<ModulesFamily> {
  const database = migratedDatabase();
  database.sqlite.exec("CREATE TABLE fixture_removed (member_id TEXT NOT NULL)");
  const storage = await temporaryFileStorage(database);
  cleanups.push(async () => {
    await storage.close();
    database.sqlite.close();
  });
  const unlinks: boolean[] = [];
  const files = new Proxy<FileStorage>(storage.files, {
    get(target, property) {
      if (property === "unlinkPending") {
        return async () => {
          unlinks.push(database.sqlite.inTransaction);
          await target.unlinkPending();
        };
      }
      const value: unknown = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const calls: HandlerCall[] = [];
  const handlers = { fixtureFiles: [] as string[], otherThrows: false };
  const onDisk = (fileId: string): boolean => existsSync(join(storage.dataDir, "files", fileId));
  const fixture: ModuleDefinition = {
    ...fixtureModule(),
    memberRemoved: ({ memberId }: MemberRemovedContext): DataRemoved => {
      calls.push({
        module: FIXTURE_MODULE_KEY,
        memberId,
        inTransaction: database.sqlite.inTransaction,
        filesOnDisk: handlers.fixtureFiles.map(onDisk),
      });
      database.sqlite.prepare("INSERT INTO fixture_removed (member_id) VALUES (?)").run(memberId);
      return { filesToRemove: handlers.fixtureFiles };
    },
  };
  const other: ModuleDefinition = {
    ...fixtureModule(),
    key: "other-notes",
    routes: [],
    eventTypes: [],
    memberRemoved: ({ memberId }: MemberRemovedContext): DataRemoved => {
      calls.push({
        module: "other-notes",
        memberId,
        inTransaction: database.sqlite.inTransaction,
        filesOnDisk: [],
      });
      if (handlers.otherThrows) throw new Error("The module failed");
      return noFilesToRemove;
    },
  };
  await useFamily({ modules: [...instanceModules, fixture, other], database, files });
  // The app's "pending file unlinks" hourly chore calls it once at start; only a removal's count.
  unlinks.length = 0;
  return { calls, unlinks, dataDir: storage.dataDir, handlers };
}

/** Stores a file owned by the member, as a module or an avatar would keep one; answers its id. */
async function storeFile(owner: SignedInTestMember, name = "note.txt"): Promise<string> {
  const file = await family.files.store(Readable.from([Buffer.from("private bytes")]), {
    familyId: family.familyId,
    ownerMemberId: owner.member.id,
    name,
    mediaType: "text/plain",
  });
  return file.id;
}

function fixtureRows(memberId: string): number {
  return sqlCount("SELECT count(*) AS n FROM fixture_removed WHERE member_id = ?", memberId);
}

describe("the modules' data", () => {
  it("calls every module's handler in the removal's transaction, a switched-off module's too", async () => {
    const modules = await useModulesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const kid = await family.makeSignedInMember({ role: "child" });
    const switched = await send("PUT", `/api/v1/modules/${FIXTURE_MODULE_KEY}/switch`, {
      cookie: admin.cookie,
      payload: { on: false },
    });
    expect(switched.statusCode, switched.body).toBe(200);

    expect((await remove(admin, kid.member.id)).statusCode).toBe(204);

    expect(modules.calls).toEqual([
      { module: FIXTURE_MODULE_KEY, memberId: kid.member.id, inTransaction: true, filesOnDisk: [] },
      { module: "other-notes", memberId: kid.member.id, inTransaction: true, filesOnDisk: [] },
    ]);
    // The switched-off module's write committed with the removal.
    expect(fixtureRows(kid.member.id)).toBe(1);
  });

  it("rolls everything back when a handler throws: the member stays, signed in, with their files", async () => {
    const modules = await useModulesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const kid = await family.makeSignedInMember({ role: "child", username: "kid" });
    const note = await storeFile(kid);
    const avatar = await storeFile(kid, "avatar.webp");
    family.database.sqlite
      .prepare("UPDATE members SET avatar_file_id = ? WHERE id = ?")
      .run(avatar, kid.member.id);
    modules.handlers.fixtureFiles = [note];
    modules.handlers.otherThrows = true;
    const sessions = sessionIdsOf(kid.member.id);
    const ended = endedSessions();

    const response = await remove(admin, kid.member.id);

    expect(response.statusCode, response.body).toBe(500);
    expect(modules.calls.map((each) => each.module)).toEqual([FIXTURE_MODULE_KEY, "other-notes"]);
    expect(fixtureRows(kid.member.id)).toBe(0);
    expect(sessionIdsOf(kid.member.id)).toEqual(sessions);
    expect(ended).toEqual([]);
    expect(await signedIn(kid.cookie)).toBe(true);
    expect((await membersSeenBy(admin)).find((each) => each.id === kid.member.id)?.state).toBe(
      "active",
    );
    expect(removedEntries()).toEqual([]);
    expect(modules.unlinks).toEqual([]);
    for (const fileId of [note, avatar]) {
      expect(family.files.getFile(family.familyId, fileId)).toBeDefined();
      expect(existsSync(join(modules.dataDir, "files", fileId))).toBe(true);
    }
    expect(sqlCount("SELECT count(*) AS n FROM file_deletions")).toBe(0);
    expect((await signIn("kid")).statusCode).toBe(200);
  });

  it("unlinks the files a handler names and the avatar only once the removal commits", async () => {
    const modules = await useModulesFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const kid = await family.makeSignedInMember({ role: "child" });
    const notes = [await storeFile(kid), await storeFile(kid)];
    const avatar = await storeFile(kid, "avatar.webp");
    family.database.sqlite
      .prepare("UPDATE members SET avatar_file_id = ? WHERE id = ?")
      .run(avatar, kid.member.id);
    modules.handlers.fixtureFiles = notes;

    expect((await remove(admin, kid.member.id)).statusCode).toBe(204);

    // Every file was still on disk while the handler ran in the transaction.
    expect(modules.calls[0]).toMatchObject({ inTransaction: true, filesOnDisk: [true, true] });
    expect(modules.unlinks.length).toBeGreaterThan(0);
    expect(modules.unlinks.every((inTransaction) => !inTransaction)).toBe(true);
    for (const fileId of [...notes, avatar]) {
      expect(family.files.getFile(family.familyId, fileId)).toBeUndefined();
      expect(existsSync(join(modules.dataDir, "files", fileId))).toBe(false);
    }
    expect(lastRemovedDetails()).toEqual({ by: "manager", sessionsEnded: 1, filesRemoved: 3 });
  });

  it("deletes the member's uploads, their bytes and unclaimed files, and their permissions", async () => {
    const modules = await useModulesFamily();
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const kid = await family.makeSignedInMember({ role: "child" });
    const now = family.clock.now();
    const uploads = new UploadRecords(family.database.db, family.familyId);
    const unfinished = await family.files.startIncoming();
    const finishedFile = await storeFile(kid);
    const upload = (incomingId: string, fileId: string | null) => ({
      id: crypto.randomUUID(),
      memberId: kid.member.id,
      incomingId,
      uploadLength: 10,
      fileName: "photo.jpg",
      mediaType: "image/jpeg",
      createdAt: now,
      expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
      fileId,
      completedAt: fileId === null ? null : now,
    });
    uploads.add(upload(unfinished, null));
    uploads.add(upload(crypto.randomUUID(), finishedFile));
    const permissions = await send("PUT", `/api/v1/members/${kid.member.id}/permissions`, {
      cookie: parent.cookie,
      payload: { permissions: { [FIXTURE_MODULE_KEY]: "none" } },
    });
    expect(permissions.statusCode, permissions.body).toBe(200);
    const byKid = (table: string): number =>
      sqlCount(`SELECT count(*) AS n FROM ${table} WHERE member_id = ?`, kid.member.id);
    expect(byKid("uploads")).toBe(2);
    expect(byKid("member_module_permissions")).toBe(1);
    expect(await family.files.incomingSize(unfinished)).toBe(0);

    expect((await remove(parent, kid.member.id)).statusCode).toBe(204);

    expect(byKid("uploads")).toBe(0);
    expect(byKid("member_module_permissions")).toBe(0);
    expect(await family.files.incomingSize(unfinished)).toBeUndefined();
    // A finished upload still listed was never claimed by a module, so its file goes too.
    expect(family.files.getFile(family.familyId, finishedFile)).toBeUndefined();
    expect(existsSync(join(modules.dataDir, "files", finishedFile))).toBe(false);
    expect(lastRemovedDetails()).toEqual({ by: "manager", sessionsEnded: 1, filesRemoved: 1 });
  });

  it("deletes the member's private notes and keeps their shared ones for the family", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const kid = await family.makeSignedInMember({ role: "child" });
    const makeNote = async (title: string): Promise<string> => {
      const response = await send("POST", "/api/v1/notes/notes", {
        cookie: kid.cookie,
        payload: { title, text: "" },
      });
      expect(response.statusCode, response.body).toBe(201);
      return response.json<{ id: string }>().id;
    };
    const privateNote = await makeNote("Diary");
    const sharedNote = await makeNote("Family memo");
    const shared = await send("PUT", `/api/v1/notes/notes/${sharedNote}/shared`, {
      cookie: kid.cookie,
    });
    expect(shared.statusCode, shared.body).toBe(200);

    expect((await remove(admin, kid.member.id)).statusCode).toBe(204);

    const listed = await get("/api/v1/notes/notes", admin.cookie);
    expect(listed.statusCode, listed.body).toBe(200);
    expect(listed.json<{ notes: { id: string; ownerId: string }[] }>().notes).toMatchObject([
      { id: sharedNote, ownerId: kid.member.id },
    ]);
    expect(sqlCount("SELECT count(*) AS n FROM notes WHERE id = ?", privateNote)).toBe(0);
  });
});

function lastRemovedDetails(): unknown {
  return auditEntries(family, "member.removed").at(-1)?.details;
}
