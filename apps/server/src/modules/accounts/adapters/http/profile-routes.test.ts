import { Readable } from "node:stream";
import {
  problemMediaType,
  problemTypes,
  type AuditEventType,
  type Profile,
  type ProblemType,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse } from "fastify";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditEntries, auditRows, TEST_USER_AGENT } from "../../../../../test/support/audit.ts";
import {
  makeFamily,
  type Family,
  type FamilyOptions,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { mediaLimit, SharpImages } from "../../../../platform/media/index.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";
import type { AvatarProcessor } from "../../ports/avatar-processor.ts";
import { SharpAvatarProcessor } from "../images/sharp-avatar-processor.ts";

let family: Family;

async function useFamily(options: FamilyOptions = {}): Promise<void> {
  await family.close();
  family = await makeFamily(options);
}

beforeEach(async () => {
  family = await makeFamily();
});
afterEach(async () => {
  await family.close();
});

type Method = "GET" | "PATCH" | "PUT" | "DELETE";

function request(
  method: Method,
  url: string,
  cookie: string,
  payload?: object,
): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method,
    url,
    headers: { ...apiHeaders, "user-agent": TEST_USER_AGENT, cookie },
    remoteAddress: family.nextAddress(),
    ...(payload === undefined ? {} : { payload }),
  });
}

function expectProblem(response: LightMyRequestResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json()).toMatchObject({ type, status });
}

/** The profile a 200 answer holds. */
function profileOf(response: LightMyRequestResponse): Profile {
  expect(response.statusCode, response.body).toBe(200);
  return response.json<Profile>();
}

/** The member's profile as the database holds it, read by the member themselves. */
async function ownProfile(member: SignedInTestMember): Promise<Profile> {
  return profileOf(await request("GET", "/api/v1/account/profile", member.cookie));
}

const profileTypes: readonly AuditEventType[] = [
  "member.profile-changed",
  "member.email-changed",
  "member.avatar-changed",
];

function profileEntries(): unknown[] {
  return profileTypes.flatMap((type) => auditEntries(family, type));
}

/** Every route that changes or reads another member's profile, as a caller calls it. */
function managedRoutes(targetId: string, fileId: string) {
  return [
    { method: "GET", url: `/api/v1/members/${targetId}/profile` },
    {
      method: "PATCH",
      url: `/api/v1/members/${targetId}/profile`,
      payload: { displayName: "Renamed" },
    },
    { method: "PUT", url: `/api/v1/members/${targetId}/avatar`, payload: { fileId } },
    { method: "DELETE", url: `/api/v1/members/${targetId}/avatar` },
  ] as const;
}

type RouteCall = ReturnType<typeof managedRoutes>[number];

function call(route: RouteCall, cookie: string): Promise<LightMyRequestResponse> {
  return request(route.method, route.url, cookie, "payload" in route ? route.payload : undefined);
}

const RED = { r: 255, g: 0, b: 0 };

/** A small photo, as a member's camera makes one. */
function photo(format: "jpeg" | "png" = "jpeg"): Promise<Buffer> {
  const image = sharp({ create: { width: 64, height: 48, channels: 3, background: RED } });
  return (format === "jpeg" ? image.jpeg() : image.png()).toBuffer();
}

/** Stores a file as a finished upload of `owner` would; answers its id. */
async function upload(
  owner: SignedInTestMember,
  bytes: Buffer,
  mediaType = "image/jpeg",
): Promise<string> {
  const file = await family.files.store(Readable.from([bytes]), {
    familyId: family.familyId,
    ownerMemberId: owner.member.id,
    name: "photo",
    mediaType,
  });
  return file.id;
}

function fileExists(fileId: string): boolean {
  return family.files.getFile(family.familyId, fileId) !== undefined;
}

function fileIdOf(avatarUrl: string | null): string {
  const id = avatarUrl?.split("/").at(-1);
  if (id === undefined) throw new Error("The member has no avatar");
  return id;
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

describe("who may see and change a profile", () => {
  it("lets every member read and change their own", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child", username: "kid" });

    const own = await ownProfile(child);
    expect(own).toEqual({
      id: child.member.id,
      username: "kid",
      displayName: child.member.displayName,
      role: "child",
      isAdmin: false,
      state: "active",
      colour: "orange",
      customColour: null,
      avatarUrl: null,
      birthday: null,
      email: null,
      pendingEmail: null,
      emailConfirmationAvailable: false,
      language: null,
      timeZone: null,
    });

    const changed = profileOf(
      await request("PATCH", "/api/v1/account/profile", child.cookie, {
        displayName: "Kiddo",
        language: "en",
      }),
    );
    expect(changed).toMatchObject({ displayName: "Kiddo", language: "en" });
    expect(await ownProfile(child)).toEqual(changed);
    const session = await request("GET", "/api/v1/session", child.cookie);
    expect(session.json()).toMatchObject({
      member: { displayName: "Kiddo", language: "en", colour: "orange", avatarUrl: null },
    });
  });

  it("lets a Parent manage a Child's profile, and an admin a Parent's", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });

    for (const [actor, target] of [
      [parent, child],
      [admin, parent],
      [admin, child],
    ] as const) {
      const fileId = await upload(actor, await photo());
      for (const route of managedRoutes(target.member.id, fileId)) {
        const response = await call(route, actor.cookie);
        expect(response.statusCode, `${route.method} ${route.url}: ${response.body}`).toBe(200);
      }
    }
    expect(await ownProfile(child)).toMatchObject({ displayName: "Renamed" });
    expect(await ownProfile(parent)).toMatchObject({ displayName: "Renamed" });
  });

  it("refuses a Child on another member, and a Parent who isn't an admin on a Parent, changing nothing", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const otherParent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const otherChild = await family.makeSignedInMember({ role: "child" });
    const before = profileEntries();

    const refusals = [
      [child, otherChild],
      [child, parent],
      [child, admin],
      [parent, otherParent],
      [parent, admin],
    ] as const;
    for (const [actor, target] of refusals) {
      const fileId = await upload(actor, await photo());
      for (const route of managedRoutes(target.member.id, fileId)) {
        expectProblem(await call(route, actor.cookie), 403, problemTypes.forbidden);
      }
      expect(fileExists(fileId)).toBe(true);
    }
    expect(profileEntries()).toEqual(before);
    expect(await ownProfile(otherParent)).toMatchObject({
      displayName: otherParent.member.displayName,
    });
  });

  it("answers not found for a member of another family, even to an admin", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const fileId = await upload(admin, await photo());
    const stranger = strangerId();

    for (const route of managedRoutes(stranger, fileId)) {
      expectProblem(await call(route, admin.cookie), 404, problemTypes.notFound);
    }
  });

  it("keeps the language and the email the member's own to change", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });

    expectProblem(
      await request("PATCH", `/api/v1/members/${child.member.id}/profile`, parent.cookie, {
        language: "en",
      }),
      400,
      problemTypes.validationFailed,
    );
    expectProblem(
      await request("PATCH", `/api/v1/members/${child.member.id}/profile`, parent.cookie, {
        email: "kid@example.com",
      }),
      400,
      problemTypes.validationFailed,
    );
    expect(await ownProfile(child)).toMatchObject({ language: null, email: null });
  });
});

describe("the time zone", () => {
  it("is set by the member to a zone or back to the family's with null, and shown on their profile", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });

    const zoned = profileOf(
      await request("PATCH", "/api/v1/account/profile", child.cookie, {
        timeZone: "Europe/Warsaw",
      }),
    );
    expect(zoned.timeZone).toBe("Europe/Warsaw");
    expect(await ownProfile(child)).toMatchObject({ timeZone: "Europe/Warsaw" });

    const followed = profileOf(
      await request("PATCH", "/api/v1/account/profile", child.cookie, { timeZone: null }),
    );
    expect(followed.timeZone).toBeNull();
    expect(await ownProfile(child)).toMatchObject({ timeZone: null });
  });

  it("refuses a zone the server doesn't know with 400, keeping the one set", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    profileOf(await request("PATCH", "/api/v1/account/profile", child.cookie, { timeZone: "UTC" }));

    for (const timeZone of ["Europe/Atlantis", "", "x".repeat(65)]) {
      expectProblem(
        await request("PATCH", "/api/v1/account/profile", child.cookie, { timeZone }),
        400,
        problemTypes.validationFailed,
      );
    }
    expect(await ownProfile(child)).toMatchObject({ timeZone: "UTC" });
  });

  it("is the member's own to change: a manager's change is refused, and they see it", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    profileOf(
      await request("PATCH", "/api/v1/account/profile", child.cookie, {
        timeZone: "Europe/Warsaw",
      }),
    );

    for (const [manager, target] of [
      [parent, child],
      [admin, parent],
    ] as const) {
      expectProblem(
        await request("PATCH", `/api/v1/members/${target.member.id}/profile`, manager.cookie, {
          timeZone: "America/New_York",
        }),
        400,
        problemTypes.validationFailed,
      );
    }
    expect(await ownProfile(parent)).toMatchObject({ timeZone: null });
    const seen = profileOf(
      await request("GET", `/api/v1/members/${child.member.id}/profile`, parent.cookie),
    );
    expect(seen.timeZone).toBe("Europe/Warsaw");
  });
});

describe("the username", () => {
  it("changes to any free one, in lowercase, and refuses one in use whatever its case", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true, username: "mum" });
    const kid = await family.makeSignedInMember({ role: "child", username: "kid" });

    expectProblem(
      await request("PATCH", "/api/v1/account/profile", kid.cookie, { username: "MUM" }),
      409,
      problemTypes.usernameTaken,
    );
    expectProblem(
      await request("PATCH", "/api/v1/account/profile", kid.cookie, { username: "no spaces" }),
      400,
      problemTypes.validationFailed,
    );
    expect(await ownProfile(kid)).toMatchObject({ username: "kid" });

    const renamed = profileOf(
      await request("PATCH", "/api/v1/account/profile", kid.cookie, { username: "Star.Kid" }),
    );
    expect(renamed.username).toBe("star.kid");
    const signIn = await family.app.inject({
      method: "POST",
      url: "/api/v1/session",
      headers: apiHeaders,
      remoteAddress: family.nextAddress(),
      payload: { username: "star.kid", password: kid.password },
    });
    expect(signIn.statusCode, signIn.body).toBe(200);
  });
});

describe("the email", () => {
  it("needs a recent sign-in", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent", recent: false });

    expectProblem(
      await request("PUT", "/api/v1/account/email", parent.cookie, { email: "dad@example.com" }),
      403,
      problemTypes.recentSignInRequired,
    );
    expect(await ownProfile(parent)).toMatchObject({ email: null });
    expect(auditEntries(family, "member.email-changed")).toEqual([]);
  });

  it("waits in lowercase until confirmed, never unique while it waits, and its entries never hold it", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const setEmail = (member: SignedInTestMember, email: string | null) =>
      request("PUT", "/api/v1/account/email", member.cookie, { email });

    // No mail server is set: the email waits, with no link sent to it.
    expect(profileOf(await setEmail(admin, "Mum@Example.com"))).toMatchObject({
      email: null,
      pendingEmail: { address: "mum@example.com", linkExpiresAt: null },
      emailConfirmationAvailable: false,
    });
    expect(profileOf(await setEmail(parent, "MUM@example.COM"))).toMatchObject({
      email: null,
      pendingEmail: { address: "mum@example.com", linkExpiresAt: null },
    });
    expectProblem(await setEmail(parent, "not an email"), 400, problemTypes.validationFailed);
    expect(profileOf(await setEmail(admin, "mother@example.com"))).toMatchObject({
      pendingEmail: { address: "mother@example.com" },
    });
    expect(await ownProfile(admin)).toMatchObject({
      email: null,
      pendingEmail: { address: "mother@example.com", linkExpiresAt: null },
    });
    expect(profileOf(await setEmail(admin, null))).toMatchObject({
      email: null,
      pendingEmail: null,
    });
    expect(await ownProfile(admin)).toMatchObject({ email: null, pendingEmail: null });

    // Nothing was confirmed, so no email changed; each typed email is a request kept for later.
    expect(auditEntries(family, "member.email-changed")).toEqual([]);
    expect(
      auditEntries(family, "member.email-confirmation-requested").map((entry) => [
        entry.actor,
        entry.targetMemberId,
        entry.outcome,
        entry.details,
      ]),
    ).toEqual([
      [
        { kind: "member", memberId: admin.member.id },
        admin.member.id,
        "succeeded",
        { sent: false },
      ],
      [
        { kind: "member", memberId: parent.member.id },
        parent.member.id,
        "succeeded",
        { sent: false },
      ],
      [
        { kind: "member", memberId: admin.member.id },
        admin.member.id,
        "succeeded",
        { sent: false },
      ],
    ]);
    const stored = JSON.stringify(auditRows(family)).toLowerCase();
    expect(stored).not.toContain("example.com");
    // Another member never sees it.
    const members = await request("GET", "/api/v1/members", admin.cookie);
    expect(members.body).not.toContain("example.com");
  });
});

describe("the colour", () => {
  it("is the first one free when a member joins, repeating past eight", async () => {
    const joined = [await family.makeSignedInMember({ role: "parent", isAdmin: true })];
    for (let added = 0; added < 8; added += 1) {
      joined.push(await family.makeSignedInMember({ role: "child" }));
    }

    // They join in the same millisecond of the fake clock, so the list's order isn't theirs.
    const members = (await request("GET", "/api/v1/members", joined[0]?.cookie ?? "")).json<{
      members: { id: string; colour: string }[];
    }>().members;
    const colours = new Map(members.map((member) => [member.id, member.colour]));
    expect(joined.map((member) => colours.get(member.member.id))).toEqual([
      "red",
      "orange",
      "yellow",
      "green",
      "teal",
      "blue",
      "violet",
      "pink",
      "red",
    ]);
  });

  it("goes to the colour a member gave up, and a Child picks their own", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    expect(
      profileOf(
        await request("PATCH", "/api/v1/account/profile", child.cookie, { colour: "violet" }),
      ),
    ).toMatchObject({ colour: "violet" });

    const next = await family.makeSignedInMember({ role: "child" });
    expect(next.member.colour).toBe("orange");
    expect(admin.member.colour).toBe("red");
  });

  it("takes a colour the member picked as #rrggbb beside their one of the eight, which stays", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    expect(
      profileOf(
        await request("PATCH", "/api/v1/account/profile", child.cookie, {
          customColour: "#1a2b3c",
        }),
      ),
    ).toMatchObject({ colour: "orange", customColour: "#1a2b3c" });
    expect(await ownProfile(child)).toMatchObject({ colour: "orange", customColour: "#1a2b3c" });
    const members = (await request("GET", "/api/v1/members", admin.cookie)).json<{
      members: { id: string; colour: string; customColour: string | null }[];
    }>().members;
    expect(members.find((member) => member.id === child.member.id)).toMatchObject({
      colour: "orange",
      customColour: "#1a2b3c",
    });
    expect((await request("GET", "/api/v1/session", child.cookie)).json()).toMatchObject({
      member: { colour: "orange", customColour: "#1a2b3c" },
    });
    // It takes none of the eight from the next member.
    expect((await family.makeSignedInMember({ role: "child" })).member).toMatchObject({
      colour: "yellow",
      customColour: null,
    });
    // The colour shown changed, which the entry names as the colour.
    expect(auditEntries(family, "member.profile-changed").map((entry) => entry.details)).toEqual([
      { fields: ["colour"] },
    ]);
  });

  it("drops the custom colour when one of the eight is chosen alone, as an older app does", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    profileOf(
      await request("PATCH", "/api/v1/account/profile", child.cookie, { customColour: "#1a2b3c" }),
    );

    expect(
      profileOf(
        await request("PATCH", "/api/v1/account/profile", child.cookie, { colour: "orange" }),
      ),
    ).toMatchObject({ colour: "orange", customColour: null });
    expect(await ownProfile(child)).toMatchObject({ colour: "orange", customColour: null });

    // Both in one change: the custom colour stays, over the new one of the eight.
    expect(
      profileOf(
        await request("PATCH", "/api/v1/account/profile", child.cookie, {
          colour: "teal",
          customColour: "#abcdef",
        }),
      ),
    ).toMatchObject({ colour: "teal", customColour: "#abcdef" });
  });

  it("goes back to the one of the eight with a custom colour of null", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    profileOf(
      await request("PATCH", "/api/v1/account/profile", child.cookie, { customColour: "#1a2b3c" }),
    );

    expect(
      profileOf(
        await request("PATCH", "/api/v1/account/profile", child.cookie, { customColour: null }),
      ),
    ).toMatchObject({ colour: "orange", customColour: null });
    expect(await ownProfile(child)).toMatchObject({ colour: "orange", customColour: null });
  });

  it("is set and dropped by a Parent on a Child's profile", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const url = `/api/v1/members/${child.member.id}/profile`;

    expect(
      profileOf(await request("PATCH", url, parent.cookie, { customColour: "#00ff7f" })),
    ).toMatchObject({ colour: "yellow", customColour: "#00ff7f" });
    expect(await ownProfile(child)).toMatchObject({ customColour: "#00ff7f" });
    expect(profileOf(await request("PATCH", url, parent.cookie, { colour: "blue" }))).toMatchObject(
      { colour: "blue", customColour: null },
    );
    expect(await ownProfile(child)).toMatchObject({ colour: "blue", customColour: null });
  });

  it("refuses #rrggbb as one of the eight", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    expectProblem(
      await request("PATCH", "/api/v1/account/profile", child.cookie, { colour: "#1a2b3c" }),
      400,
      problemTypes.validationFailed,
    );
    expect(await ownProfile(child)).toMatchObject({ colour: "orange", customColour: null });
  });

  it.each(["#1A2B3C", "#123", "1a2b3c", "#1a2b3g", "black"])(
    "refuses %s as a custom colour",
    async (customColour) => {
      const member = await family.makeSignedInMember({ role: "parent", isAdmin: true });
      expectProblem(
        await request("PATCH", "/api/v1/account/profile", member.cookie, { customColour }),
        400,
        problemTypes.validationFailed,
      );
      expect(await ownProfile(member)).toMatchObject({ customColour: null });
    },
  );
});

function setBirthday(
  member: SignedInTestMember,
  birthday: object | null,
): Promise<LightMyRequestResponse> {
  return request("PATCH", "/api/v1/account/profile", member.cookie, { birthday });
}

describe("the birthday", () => {
  it("is set by a Child, shown to every member, and removed with null", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });

    expect(profileOf(await setBirthday(child, { day: 14, month: 7, year: 2016 }))).toMatchObject({
      birthday: { day: 14, month: 7, year: 2016 },
    });
    const members = (await request("GET", "/api/v1/members", admin.cookie)).json<{
      members: { id: string; birthday: unknown }[];
    }>().members;
    expect(members.find((member) => member.id === child.member.id)?.birthday).toEqual({
      day: 14,
      month: 7,
      year: 2016,
    });
    expect(profileOf(await setBirthday(child, null))).toMatchObject({ birthday: null });
  });

  it("takes 29 February with no year or a leap year, and refuses a day that doesn't exist or is to come", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });

    expect(profileOf(await setBirthday(child, { day: 29, month: 2 }))).toMatchObject({
      birthday: { day: 29, month: 2 },
    });
    expect(profileOf(await setBirthday(child, { day: 29, month: 2, year: 2016 }))).toMatchObject({
      birthday: { day: 29, month: 2, year: 2016 },
    });
    for (const impossible of [
      { day: 29, month: 2, year: 2015 },
      { day: 31, month: 4 },
      { day: 0, month: 1 },
      { day: 1, month: 13 },
      { day: 1, month: 1, year: 1899 },
      // The fake clock stands on 1 March 2026.
      { day: 2, month: 3, year: 2026 },
      { day: 1, month: 1, year: 2027 },
    ]) {
      expectProblem(await setBirthday(child, impossible), 400, problemTypes.validationFailed);
    }
    expect(profileOf(await setBirthday(child, { day: 1, month: 3, year: 2026 }))).toMatchObject({
      birthday: { day: 1, month: 3, year: 2026 },
    });
  });
});

describe("the audit entries of a profile", () => {
  it("records one entry per change, naming only the fields that changed", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child", username: "kid" });

    profileOf(
      await request("PATCH", `/api/v1/members/${child.member.id}/profile`, admin.cookie, {
        displayName: child.member.displayName,
        username: "Kiddo",
        colour: "orange",
        birthday: { day: 1, month: 5 },
      }),
    );
    // As it is already: no entry.
    profileOf(
      await request("PATCH", "/api/v1/account/profile", child.cookie, {
        username: "KIDDO",
        displayName: ` ${child.member.displayName} `,
        birthday: { day: 1, month: 5 },
        language: null,
      }),
    );
    profileOf(
      await request("PATCH", "/api/v1/account/profile", child.cookie, {
        language: "pl",
        colour: "teal",
      }),
    );

    expect(
      auditEntries(family, "member.profile-changed").map((entry) => [
        entry.actor,
        entry.targetMemberId,
        entry.outcome,
        entry.details,
      ]),
    ).toEqual([
      [
        { kind: "member", memberId: admin.member.id },
        child.member.id,
        "succeeded",
        { fields: ["username", "birthday"], username: { before: "kid", after: "kiddo" } },
      ],
      [
        { kind: "member", memberId: child.member.id },
        child.member.id,
        "succeeded",
        { fields: ["language", "colour"] },
      ],
    ]);
  });
});

describe("the avatar", () => {
  it("is made from the caller's own upload, replacing the old one and deleting both files", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });

    const firstUpload = await upload(parent, await photo());
    const first = profileOf(
      await request("PUT", `/api/v1/members/${child.member.id}/avatar`, parent.cookie, {
        fileId: firstUpload,
      }),
    );
    expect(first.avatarUrl).toMatch(/^\/api\/v1\/files\/[0-9a-f-]{36}$/);
    const firstAvatar = fileIdOf(first.avatarUrl);
    expect(fileExists(firstUpload)).toBe(false);
    expect(family.files.getFile(family.familyId, firstAvatar)).toMatchObject({
      ownerMemberId: child.member.id,
      mediaType: "image/webp",
      name: "avatar.webp",
    });
    const download = await request("GET", first.avatarUrl ?? "", child.cookie);
    expect(download.statusCode).toBe(200);
    expect(download.headers["content-type"]).toContain("image/webp");
    expect(await sharp(download.rawPayload).metadata()).toMatchObject({
      format: "webp",
      width: 512,
      height: 512,
    });

    const secondUpload = await upload(child, await photo("png"), "image/png");
    const second = profileOf(
      await request("PUT", "/api/v1/account/avatar", child.cookie, { fileId: secondUpload }),
    );
    const secondAvatar = fileIdOf(second.avatarUrl);
    expect(secondAvatar).not.toBe(firstAvatar);
    expect(fileExists(firstAvatar)).toBe(false);
    expect(fileExists(secondUpload)).toBe(false);
    expect(fileExists(secondAvatar)).toBe(true);
    const members = (await request("GET", "/api/v1/members", parent.cookie)).json<{
      members: { id: string; avatarUrl: string | null }[];
    }>().members;
    expect(members.find((member) => member.id === child.member.id)?.avatarUrl).toBe(
      second.avatarUrl,
    );

    const removed = profileOf(await request("DELETE", "/api/v1/account/avatar", child.cookie));
    expect(removed.avatarUrl).toBeNull();
    expect(fileExists(secondAvatar)).toBe(false);
    // Removing none changes nothing.
    profileOf(await request("DELETE", "/api/v1/account/avatar", child.cookie));

    expect(
      auditEntries(family, "member.avatar-changed").map((entry) => [
        entry.actor,
        entry.targetMemberId,
        entry.details,
      ]),
    ).toEqual([
      [{ kind: "member", memberId: parent.member.id }, child.member.id, { change: "set" }],
      [{ kind: "member", memberId: child.member.id }, child.member.id, { change: "set" }],
      [{ kind: "member", memberId: child.member.id }, child.member.id, { change: "removed" }],
    ]);
  });

  it("refuses another member's upload, a file that isn't a JPEG, PNG or WebP, and one too large", async () => {
    const pretendLarge: AvatarProcessor = (() => {
      const real = new SharpAvatarProcessor(mediaLimit(), new SharpImages());
      return {
        inspect: async (source) => {
          const info = await real.inspect(source);
          return info === undefined ? undefined : { ...info, pixels: 40_000_001 };
        },
        process: (source) => real.process(source),
      };
    })();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    const setAvatar = (fileId: string) =>
      request("PUT", "/api/v1/account/avatar", child.cookie, { fileId });
    const expectRefused = async (fileId: string, reasons: readonly string[]) => {
      const response = await setAvatar(fileId);
      expectProblem(response, 422, problemTypes.avatarUnusable);
      expect(response.json()).toMatchObject({ reasons });
      expect(fileExists(fileId)).toBe(true);
    };

    await expectRefused(await upload(admin, await photo()), ["not-own-upload"]);
    const missing = await setAvatar(crypto.randomUUID());
    expectProblem(missing, 422, problemTypes.avatarUnusable);
    expect(missing.json()).toMatchObject({ reasons: ["not-own-upload"] });
    await expectRefused(await upload(child, Buffer.from("hello"), "text/plain"), [
      "unsupported-type",
    ]);
    await expectRefused(await upload(child, await photo(), "image/heic"), ["unsupported-type"]);
    // Named a PNG, but its bytes are no image.
    await expectRefused(await upload(child, Buffer.from("not really a png"), "image/png"), [
      "unsupported-type",
    ]);
    const gif = await sharp({ create: { width: 4, height: 4, channels: 3, background: RED } })
      .gif()
      .toBuffer();
    await expectRefused(await upload(child, gif, "image/png"), ["unsupported-type"]);
    expect(await ownProfile(child)).toMatchObject({ avatarUrl: null });
    expect(auditEntries(family, "member.avatar-changed")).toEqual([]);

    await useFamily({ avatarProcessor: pretendLarge });
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const kid = await family.makeSignedInMember({ role: "child" });
    const large = await upload(kid, await photo());
    const response = await request("PUT", "/api/v1/account/avatar", kid.cookie, {
      fileId: large,
    });
    expectProblem(response, 422, problemTypes.avatarUnusable);
    expect(response.json()).toMatchObject({ reasons: ["too-many-pixels"] });
    expect(fileExists(large)).toBe(true);
  });

  it("refuses the caller's own avatar as the photo, keeping it", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const own = profileOf(
      await request("PUT", "/api/v1/account/avatar", parent.cookie, {
        fileId: await upload(parent, await photo()),
      }),
    );
    const ownAvatar = fileIdOf(own.avatarUrl);

    const response = await request(
      "PUT",
      `/api/v1/members/${child.member.id}/avatar`,
      parent.cookie,
      {
        fileId: ownAvatar,
      },
    );

    expectProblem(response, 422, problemTypes.avatarUnusable);
    expect(response.json()).toMatchObject({ reasons: ["not-own-upload"] });
    expect(fileExists(ownAvatar)).toBe(true);
    expect(await ownProfile(parent)).toMatchObject({ avatarUrl: own.avatarUrl });
    expect(auditEntries(family, "member.avatar-changed")).toHaveLength(1);
  });
});
