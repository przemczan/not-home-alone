import { readFile } from "node:fs/promises";
import {
  notificationSettingsRoutes,
  problemMediaType,
  problemTypes,
  type NotificationSettings,
  type ProblemType,
} from "@nothomealone/contracts";
import { openApiFiles } from "@nothomealone/contracts/openapi-files";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import {
  composedFixtureModule,
  FIXTURE_MODULE_KEY,
  NOTE_ADDED_NOTIFICATION,
  noteAddedNotification,
} from "../../../../test/fixture-module/index.ts";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../modules.ts";
import { apiHeaders } from "../../../test-support/test-app.ts";
import { ADMIN_RESET, platformNotificationTypes } from "../platform-notification-types.ts";

/** The part of an OpenAPI document the test reads: each path's operations by method. */
const openApiPaths = z.object({
  paths: z.record(z.string(), z.record(z.string(), z.object({ operationId: z.string() }))),
});

const SETTINGS_URL = notificationSettingsRoutes.getNotificationSettings.path;
const QUIET_HOURS_URL = notificationSettingsRoutes.setQuietHours.path;
const ADMIN_TYPES = platformNotificationTypes.map((type) => type.name);

function typeUrl(type: string): string {
  return notificationSettingsRoutes.setNotificationTypeSetting.path.replace(
    ":type",
    encodeURIComponent(type),
  );
}

interface Setup {
  readonly family: Family;
  readonly admin: SignedInTestMember;
  readonly parent: SignedInTestMember;
  readonly child: SignedInTestMember;
}

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

/** A family on the instance's modules and the fixture, which declares a notification type. */
async function setup(): Promise<Setup> {
  const fixture = composedFixtureModule(undefined, { notificationTypes: [noteAddedNotification] });
  const family = await makeFamily({ modules: [...instanceModules, fixture.create] });
  families.push(family);
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  const parent = await family.makeSignedInMember({ role: "parent" });
  const child = await family.makeSignedInMember({ role: "child" });
  return { family, admin, parent, child };
}

async function get(family: Family, member?: SignedInTestMember): Promise<InjectResponse> {
  return family.app.inject({
    method: "GET",
    url: SETTINGS_URL,
    headers: member === undefined ? {} : { cookie: member.cookie },
  });
}

async function put(
  family: Family,
  url: string,
  member: SignedInTestMember | undefined,
  payload: object,
): Promise<InjectResponse> {
  return family.app.inject({
    method: "PUT",
    url,
    headers: member === undefined ? apiHeaders : { ...apiHeaders, cookie: member.cookie },
    payload,
  });
}

function settingsOf(response: InjectResponse): NotificationSettings {
  expect(response.statusCode, response.body).toBe(200);
  return response.json<NotificationSettings>();
}

function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

function typeNames(settings: NotificationSettings): string[] {
  return settings.types.map((type) => type.type);
}

async function switchFixture({ family, admin }: Setup, on: boolean): Promise<void> {
  const response = await put(family, `/api/v1/modules/${FIXTURE_MODULE_KEY}/switch`, admin, {
    on,
  });
  expect(response.statusCode, response.body).toBe(200);
}

describe("GET the notification settings", () => {
  it("answers the caller's types with both channels on, quiet hours offered off, and their zone", async () => {
    const { family, parent } = await setup();

    const settings = settingsOf(await get(family, parent));

    expect(settings.timeZone).toBe("UTC");
    expect(settings.quietHours).toEqual({ enabled: false, from: "22:00", to: "07:00" });
    expect(settings.types).toContainEqual({
      type: NOTE_ADDED_NOTIFICATION,
      moduleKey: FIXTURE_MODULE_KEY,
      namespace: FIXTURE_MODULE_KEY,
      labelKey: noteAddedNotification.titleKey,
      inApp: true,
      push: true,
    });
    expect(typeNames(settings)).not.toContain(ADMIN_RESET);
  });

  it("lists the admin alerts to an admin alone", async () => {
    const { family, admin, parent, child } = await setup();

    expect(typeNames(settingsOf(await get(family, admin)))).toEqual(
      expect.arrayContaining([...ADMIN_TYPES, NOTE_ADDED_NOTIFICATION]),
    );
    for (const member of [parent, child]) {
      const names = typeNames(settingsOf(await get(family, member)));
      for (const type of ADMIN_TYPES) expect(names).not.toContain(type);
    }
  });

  it("follows the caller's own time zone once they pick one", async () => {
    const { family, child } = await setup();
    const changed = await family.app.inject({
      method: "PATCH",
      url: "/api/v1/account/profile",
      headers: { ...apiHeaders, cookie: child.cookie },
      payload: { timeZone: "Europe/Warsaw" },
    });
    expect(changed.statusCode, changed.body).toBe(200);

    expect(settingsOf(await get(family, child)).timeZone).toBe("Europe/Warsaw");
  });

  it("leaves out a switched-off module's types", async () => {
    const context = await setup();
    const { family, parent } = context;

    await switchFixture(context, false);

    expect(typeNames(settingsOf(await get(family, parent)))).not.toContain(NOTE_ADDED_NOTIFICATION);
  });

  it("answers 401 signed out", async () => {
    const { family } = await setup();
    expectProblem(await get(family), 401, problemTypes.signInRequired);
  });

  it("is in the committed OpenAPI file, with its changes", async () => {
    const committed = openApiPaths.parse(JSON.parse(await readFile(openApiFiles.v1, "utf8")));

    expect(
      Object.values(notificationSettingsRoutes).map(
        (route) =>
          committed.paths[route.path.replace(/:(\w+)/g, "{$1}")]?.[route.method]?.operationId,
      ),
    ).toEqual(Object.values(notificationSettingsRoutes).map((route) => route.operationId));
  });
});

describe("PUT a notification type's setting", () => {
  it("changes the caller's setting alone and answers the whole settings", async () => {
    const { family, parent, child } = await setup();

    const settings = settingsOf(
      await put(family, typeUrl(NOTE_ADDED_NOTIFICATION), parent, { inApp: false, push: true }),
    );

    expect(settings.types.find((type) => type.type === NOTE_ADDED_NOTIFICATION)).toMatchObject({
      inApp: false,
      push: true,
    });
    expect(settingsOf(await get(family, parent))).toEqual(settings);
    const childs = settingsOf(await get(family, child));
    expect(childs.types.find((type) => type.type === NOTE_ADDED_NOTIFICATION)).toMatchObject({
      inApp: true,
      push: true,
    });
  });

  it("lets an admin change an admin alert", async () => {
    const { family, admin } = await setup();

    const settings = settingsOf(
      await put(family, typeUrl(ADMIN_RESET), admin, { inApp: false, push: false }),
    );

    expect(settings.types.find((type) => type.type === ADMIN_RESET)).toMatchObject({
      inApp: false,
      push: false,
    });
  });

  it("answers 404 for a type nobody declares, an admin alert to a non-admin and a switched-off module's type", async () => {
    const context = await setup();
    const { family, parent, child } = context;
    const change = { inApp: false, push: false };

    for (const [member, type] of [
      [parent, "fixture-notes.unknown"],
      [parent, ADMIN_RESET],
      [child, ADMIN_RESET],
    ] as const) {
      expectProblem(
        await put(family, typeUrl(type), member, change),
        404,
        problemTypes.notificationTypeNotFound,
      );
    }
    await switchFixture(context, false);
    expectProblem(
      await put(family, typeUrl(NOTE_ADDED_NOTIFICATION), parent, change),
      404,
      problemTypes.notificationTypeNotFound,
    );
    await switchFixture(context, true);
    const settings = settingsOf(await get(family, parent));
    expect(settings.types.every((type) => type.inApp && type.push)).toBe(true);
  });

  it("refuses a body that isn't both channels with 400", async () => {
    const { family, parent } = await setup();

    for (const payload of [
      { inApp: false },
      { inApp: "no", push: true },
      { inApp: true, push: true, extra: 1 },
    ]) {
      expectProblem(
        await put(family, typeUrl(NOTE_ADDED_NOTIFICATION), parent, payload),
        400,
        problemTypes.validationFailed,
      );
    }
  });

  it("answers 401 signed out", async () => {
    const { family } = await setup();
    expectProblem(
      await put(family, typeUrl(NOTE_ADDED_NOTIFICATION), undefined, { inApp: true, push: true }),
      401,
      problemTypes.signInRequired,
    );
  });
});

describe("PUT the quiet hours", () => {
  it("sets the caller's quiet hours and answers the whole settings", async () => {
    const { family, parent, child } = await setup();

    const settings = settingsOf(
      await put(family, QUIET_HOURS_URL, parent, { enabled: true, from: "21:30", to: "06:15" }),
    );

    expect(settings.quietHours).toEqual({ enabled: true, from: "21:30", to: "06:15" });
    expect(settingsOf(await get(family, parent))).toEqual(settings);
    expect(settingsOf(await get(family, child)).quietHours).toEqual({
      enabled: false,
      from: "22:00",
      to: "07:00",
    });
  });

  it.each([
    ["an hour past 23", { enabled: true, from: "24:00", to: "07:00" }],
    ["one digit for the hour", { enabled: true, from: "7:00", to: "22:00" }],
    ["a minute past 59", { enabled: true, from: "22:60", to: "07:00" }],
    ["seconds", { enabled: true, from: "22:00:00", to: "07:00" }],
    ["no enabled", { from: "22:00", to: "07:00" }],
  ])("refuses %s with 400", async (_case, payload) => {
    const { family, parent } = await setup();

    expectProblem(
      await put(family, QUIET_HOURS_URL, parent, payload),
      400,
      problemTypes.validationFailed,
    );
    expect(settingsOf(await get(family, parent)).quietHours.enabled).toBe(false);
  });

  it("refuses the same start and end with 400, keeping what was set", async () => {
    const { family, parent } = await setup();
    settingsOf(
      await put(family, QUIET_HOURS_URL, parent, { enabled: true, from: "22:00", to: "07:00" }),
    );

    expectProblem(
      await put(family, QUIET_HOURS_URL, parent, { enabled: true, from: "08:00", to: "08:00" }),
      400,
      problemTypes.validationFailed,
    );
    expect(settingsOf(await get(family, parent)).quietHours).toEqual({
      enabled: true,
      from: "22:00",
      to: "07:00",
    });
  });

  it("answers 401 signed out", async () => {
    const { family } = await setup();
    expectProblem(
      await put(family, QUIET_HOURS_URL, undefined, { enabled: true, from: "22:00", to: "07:00" }),
      401,
      problemTypes.signInRequired,
    );
  });
});
