import {
  CALENDAR_MODULE_KEY,
  CHAT_MODULE_KEY,
  defineLiveEvent,
  defineRoute,
  DOCUMENTS_MODULE_KEY,
  LOCATION_MODULE_KEY,
  NOTES_MODULE_KEY,
  problemMediaType,
  problemTypes,
  REWARDS_MODULE_KEY,
  SHOPPING_LIST_MODULE_KEY,
  TASKS_MODULE_KEY,
  type ModuleRouteDefinition,
  type ProblemType,
  WEBHOOKS_MODULE_KEY,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import {
  FIXTURE_MODULE_KEY,
  fixtureModule,
  fixtureRoutes,
  noteAddedEvent,
} from "../../../test/fixture-module/index.ts";
import { auditEntries, TEST_USER_AGENT } from "../../../test/support/audit.ts";
import { makeFamily, type Family, type FamilyOptions } from "../../../test/support/members.ts";
import { modules as instanceModules } from "../../modules.ts";
import { apiHeaders, buildTestApp, silentLogger } from "../../test-support/test-app.ts";
import { DomainEventBus } from "../events/domain-event-bus.ts";
import { RouteRegistrationError } from "../http/routes.ts";
import { moduleRoute, type ModuleDefinition, type RoleDefaults } from "./module-definition.ts";
import { ModuleRegistrationError } from "./module-registry.ts";
import { ModuleSwitched } from "./module-switched.ts";

const listUrl = fixtureRoutes.listNotes.path;
const switchUrl = `/api/v1/modules/${FIXTURE_MODULE_KEY}/switch`;

const families: Family[] = [];

/** A GET answered with no session, as the calendar's feed is; it tells whether a caller came. */
const secretLinkRoute = defineRoute({
  method: "get",
  path: "/api/v1/fixture-notes/link/:secret",
  operationId: "readFixtureNotesByLink",
  description: "Reads the fixture's notes by a secret link, for tests.",
  module: FIXTURE_MODULE_KEY,
  access: "secret-link",
  request: { params: z.strictObject({ secret: z.string() }) },
  responses: { 200: z.strictObject({ signedIn: z.boolean() }) },
});

/** The fixture with {@link secretLinkRoute} too. */
function fixtureWithSecretLink(roleDefaults?: RoleDefaults): ModuleDefinition {
  const module = fixtureModule(roleDefaults);
  return {
    ...module,
    routes: [
      ...module.routes,
      moduleRoute(secretLinkRoute, (_input, context) => ({
        status: 200,
        body: { signedIn: context.caller !== null },
      })),
    ],
  };
}

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

async function familyWith(options: FamilyOptions = {}): Promise<Family> {
  const family = await makeFamily({ modules: [...instanceModules, fixtureModule()], ...options });
  families.push(family);
  return family;
}

function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

async function switchModule(family: Family, cookie: string, on: boolean): Promise<InjectResponse> {
  return family.app.inject({
    method: "PUT",
    url: switchUrl,
    headers: { ...apiHeaders, cookie },
    payload: { on },
  });
}

// The instance's modules come too: the app serves every module route of the route table.
const withModules = async (modules: readonly ModuleDefinition[]): Promise<unknown> =>
  buildTestApp({ modules: [...instanceModules, ...modules] }).then(
    async (testApp) => {
      await testApp.close();
      return "started";
    },
    (error: unknown) => error,
  );

describe("starting with modules", () => {
  it("starts with a valid module", async () => {
    await expect(withModules([fixtureModule()])).resolves.toBe("started");
  });

  it("refuses two modules with the same key", async () => {
    await expect(withModules([fixtureModule(), fixtureModule()])).resolves.toEqual(
      expect.objectContaining({
        name: ModuleRegistrationError.name,
        message: expect.stringContaining("share the key"),
      }),
    );
  });

  it.each(["Fixture", "fixture_notes", "fixture-", "-fixture", "fixture--notes", ""])(
    "refuses the key %j, which isn't kebab-case",
    async (key) => {
      await expect(withModules([{ ...fixtureModule(), key }])).resolves.toBeInstanceOf(
        ModuleRegistrationError,
      );
    },
  );

  it("refuses a route that names another module", async () => {
    const module = fixtureModule();
    const [first, ...rest] = module.routes;
    const stray = { ...first!, route: { ...first!.route, module: "other" } };
    await expect(withModules([{ ...module, routes: [stray, ...rest] }])).resolves.toEqual(
      expect.objectContaining({ message: expect.stringContaining("not its own") }),
    );
  });

  it("refuses a module route with an access level modules don't have", async () => {
    const module = fixtureModule();
    const [first, ...rest] = module.routes;
    const route: unknown = { ...first!.route, access: "member" };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a route the types refuse, as a JavaScript caller could pass.
    const loose = { ...first!, route: route as ModuleRouteDefinition };
    await expect(withModules([{ ...module, routes: [loose, ...rest] }])).resolves.toEqual(
      expect.objectContaining({ message: expect.stringContaining("view, edit or admin") }),
    );
  });

  it.each(["post", "put", "patch", "delete"] as const)(
    "refuses a secret-link route on %s, as only a GET may have it",
    async (method) => {
      const module = fixtureModule();
      const [first, ...rest] = module.routes;
      const route: unknown = { ...first!.route, method, access: "secret-link" };
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a route the types refuse, as a JavaScript caller could pass.
      const loose = { ...first!, route: route as ModuleRouteDefinition };
      await expect(withModules([{ ...module, routes: [loose, ...rest] }])).resolves.toEqual(
        expect.objectContaining({
          name: ModuleRegistrationError.name,
          message: expect.stringContaining("secret-link access, which only a GET may have"),
        }),
      );
    },
  );

  it("starts with a secret-link GET", async () => {
    await expect(withModules([fixtureWithSecretLink()])).resolves.toBe("started");
  });

  it("refuses two routes with the same operationId across modules", async () => {
    const other = { ...fixtureModule(), key: "other-notes", eventTypes: [] };
    const routes = other.routes.map((each) => ({
      ...each,
      route: { ...each.route, module: "other-notes" },
    }));
    await expect(withModules([fixtureModule(), { ...other, routes }])).resolves.toBeInstanceOf(
      RouteRegistrationError,
    );
  });

  it.each([
    ["another module's", defineLiveEvent("other-notes.note-added", {})],
    ["a platform", defineLiveEvent("note-added", {})],
  ])("refuses %s live event type", async (_case, eventType) => {
    await expect(withModules([{ ...fixtureModule(), eventTypes: [eventType] }])).resolves.toEqual(
      expect.objectContaining({
        name: ModuleRegistrationError.name,
        message: expect.stringContaining(`is not ${FIXTURE_MODULE_KEY}.<name>`),
      }),
    );
  });

  it("refuses a live event type declared twice", async () => {
    await expect(
      withModules([{ ...fixtureModule(), eventTypes: [noteAddedEvent, noteAddedEvent] }]),
    ).resolves.toEqual(expect.objectContaining({ message: expect.stringContaining("twice") }));
  });
});

/** Only admins have it, whatever their role. */
function webhooks(permission: string): object {
  return { key: WEBHOOKS_MODULE_KEY, on: true, requires: [], permission };
}

function documents(permission: string): object {
  return { key: DOCUMENTS_MODULE_KEY, on: true, requires: [], permission };
}

/** The calendar module as GET /api/v1/modules lists it for a caller with this permission. */
function calendar(permission: string): object {
  return { key: CALENDAR_MODULE_KEY, on: true, requires: [], permission };
}

/** The tasks module as GET /api/v1/modules lists it for a caller with this permission. */
function tasks(permission: string): object {
  return { key: TASKS_MODULE_KEY, on: true, requires: [], permission };
}

/** The rewards module, which requires tasks, as GET /api/v1/modules lists it. */
function rewards(permission: string, on = true): object {
  return { key: REWARDS_MODULE_KEY, on, requires: [TASKS_MODULE_KEY], permission };
}

describe("GET /api/v1/modules", () => {
  it("lists every module on in a fresh database, with the caller's role default", async () => {
    const family = await familyWith({
      modules: [...instanceModules, fixtureModule({ parent: "edit", child: "none" })],
    });
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });

    const listed = async (cookie: string): Promise<unknown> =>
      (
        await family.app.inject({ method: "GET", url: "/api/v1/modules", headers: { cookie } })
      ).json();

    const shoppingList = {
      key: SHOPPING_LIST_MODULE_KEY,
      on: true,
      requires: [],
      permission: "edit",
    };
    const chat = { key: CHAT_MODULE_KEY, on: true, requires: [], permission: "edit" };
    const notes = { key: NOTES_MODULE_KEY, on: true, requires: [], permission: "edit" };
    const location = { key: LOCATION_MODULE_KEY, on: true, requires: [], permission: "edit" };
    expect(await listed(admin.cookie)).toEqual({
      modules: [
        shoppingList,
        calendar("edit"),
        chat,
        tasks("edit"),
        rewards("edit"),
        notes,
        location,
        documents("edit"),
        webhooks("edit"),
        { key: FIXTURE_MODULE_KEY, on: true, requires: [], permission: "edit" },
      ],
    });
    expect(await listed(parent.cookie)).toEqual({
      modules: [
        shoppingList,
        calendar("edit"),
        chat,
        tasks("edit"),
        rewards("edit"),
        notes,
        location,
        documents("edit"),
        webhooks("none"),
        { key: FIXTURE_MODULE_KEY, on: true, requires: [], permission: "edit" },
      ],
    });
    expect(await listed(child.cookie)).toEqual({
      modules: [
        shoppingList,
        calendar("view"),
        chat,
        tasks("view"),
        rewards("view"),
        notes,
        location,
        documents("view"),
        webhooks("none"),
        { key: FIXTURE_MODULE_KEY, on: true, requires: [], permission: "none" },
      ],
    });
  });

  it("refuses a signed-out caller", async () => {
    const family = await familyWith();
    expectProblem(
      await family.app.inject({ method: "GET", url: "/api/v1/modules" }),
      401,
      problemTypes.signInRequired,
    );
  });
});

describe("PUT /api/v1/modules/{key}/switch", () => {
  it("switches a module off and on again at once, with no restart", async () => {
    const family = await familyWith();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const list = async (): Promise<InjectResponse> =>
      family.app.inject({ method: "GET", url: listUrl, headers: { cookie: admin.cookie } });

    expect((await list()).statusCode).toBe(200);

    const off = await switchModule(family, admin.cookie, false);
    expect(off.statusCode, off.body).toBe(200);
    expect(off.json()).toEqual({
      key: FIXTURE_MODULE_KEY,
      on: false,
      requires: [],
      permission: "edit",
    });
    expectProblem(await list(), 404, problemTypes.moduleSwitchedOff);

    const on = await switchModule(family, admin.cookie, true);
    expect(on.json()).toEqual({
      key: FIXTURE_MODULE_KEY,
      on: true,
      requires: [],
      permission: "edit",
    });
    expect((await list()).json()).toEqual({ notes: [] });
  });

  it("answers every caller of a switched-off module 404, before anything else", async () => {
    const family = await familyWith();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    await switchModule(family, admin.cookie, false);

    const call = async (method: "GET" | "POST", cookie?: string): Promise<InjectResponse> =>
      family.app.inject({
        method,
        url: listUrl,
        headers: { ...apiHeaders, ...(cookie === undefined ? {} : { cookie }) },
        ...(method === "POST" ? { payload: { text: "milk" } } : {}),
      });

    expectProblem(await call("GET"), 404, problemTypes.moduleSwitchedOff);
    expectProblem(await call("GET", admin.cookie), 404, problemTypes.moduleSwitchedOff);
    // A Child would be refused the edit route for their permission while the module is on.
    expectProblem(await call("POST", child.cookie), 404, problemTypes.moduleSwitchedOff);
  });

  it("refuses a member who isn't an admin", async () => {
    const family = await familyWith();
    const parent = await family.makeSignedInMember({ role: "parent" });
    expectProblem(await switchModule(family, parent.cookie, false), 403, problemTypes.forbidden);
  });

  it("refuses an admin without a recent sign-in", async () => {
    const family = await familyWith();
    const admin = await family.makeSignedInMember({
      role: "parent",
      isAdmin: true,
      recent: false,
    });
    expectProblem(
      await switchModule(family, admin.cookie, false),
      403,
      problemTypes.recentSignInRequired,
    );
  });

  it("answers an unknown key with module-not-found", async () => {
    const family = await familyWith();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    expectProblem(
      await family.app.inject({
        method: "PUT",
        url: "/api/v1/modules/no-such-module/switch",
        headers: { ...apiHeaders, cookie: admin.cookie },
        payload: { on: false },
      }),
      404,
      problemTypes.moduleNotFound,
    );
  });

  it("publishes one ModuleSwitched per real change, and none for the same state", async () => {
    const events = new DomainEventBus(silentLogger);
    const published: ModuleSwitched[] = [];
    events.subscribe(ModuleSwitched, (event) => {
      published.push(event);
    });
    const family = await familyWith({ events });
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    await switchModule(family, admin.cookie, true);
    expect(published).toEqual([]);

    await switchModule(family, admin.cookie, false);
    await switchModule(family, admin.cookie, false);
    expect(published).toHaveLength(1);
    expect(published[0]).toMatchObject({
      moduleKey: FIXTURE_MODULE_KEY,
      on: false,
      byMemberId: admin.member.id,
      occurredAt: family.clock.now(),
    });

    await switchModule(family, admin.cookie, true);
    expect(published.map((event) => event.on)).toEqual([false, true]);
  });

  it("records each real switch in the audit log, with who, the address and the user agent", async () => {
    const family = await familyWith();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const switchFrom = async (on: boolean): Promise<InjectResponse> =>
      family.app.inject({
        method: "PUT",
        url: switchUrl,
        headers: { ...apiHeaders, cookie: admin.cookie, "user-agent": TEST_USER_AGENT },
        remoteAddress: "203.0.113.50",
        payload: { on },
      });

    expect((await switchFrom(true)).statusCode).toBe(200);
    expect(auditEntries(family, "module.switched")).toEqual([]);

    expect((await switchFrom(false)).statusCode).toBe(200);
    await switchFrom(false);
    family.clock.advance({ minutes: 1 });
    expect((await switchFrom(true)).statusCode).toBe(200);

    const expected = {
      id: expect.any(String),
      type: "module.switched",
      actor: { kind: "member", memberId: admin.member.id },
      targetMemberId: null,
      outcome: "succeeded",
      ip: "203.0.113.50",
      userAgent: TEST_USER_AGENT,
    };
    const switchedAt = family.clock.now().getTime();
    expect(auditEntries(family, "module.switched")).toEqual([
      {
        ...expected,
        details: { module: FIXTURE_MODULE_KEY, on: false },
        at: new Date(switchedAt - 60_000).toISOString(),
      },
      {
        ...expected,
        details: { module: FIXTURE_MODULE_KEY, on: true },
        at: new Date(switchedAt).toISOString(),
      },
    ]);
  });

  it("records nothing for a refused switch", async () => {
    const family = await familyWith();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const stale = await family.makeSignedInMember({ role: "parent", isAdmin: true, recent: false });
    await switchModule(family, parent.cookie, false);
    await switchModule(family, stale.cookie, false);
    expect(auditEntries(family, "module.switched")).toEqual([]);
  });

  it("refuses switching a module on while one it requires is off, naming it", async () => {
    const family = await familyWith();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const switchTo = async (key: string, on: boolean): Promise<InjectResponse> =>
      family.app.inject({
        method: "PUT",
        url: `/api/v1/modules/${key}/switch`,
        headers: { ...apiHeaders, cookie: admin.cookie },
        payload: { on },
      });
    expect((await switchTo(TASKS_MODULE_KEY, false)).statusCode).toBe(200);
    const rowsBefore = auditEntries(family, "module.switched").length;

    const refused = await switchTo(REWARDS_MODULE_KEY, true);

    expectProblem(refused, 409, problemTypes.moduleRequiresModule);
    expect(refused.json()).toMatchObject({ reasons: [TASKS_MODULE_KEY] });
    expect(auditEntries(family, "module.switched")).toHaveLength(rowsBefore);
    // Switching the required one back on leaves the one needing it off, until it is switched on.
    expect((await switchTo(TASKS_MODULE_KEY, true)).json()).toEqual(tasks("edit"));
    expect((await switchTo(REWARDS_MODULE_KEY, true)).json()).toEqual(rewards("edit"));
  });

  it("switches the modules requiring one off with it, each with its audit row and its event", async () => {
    const events = new DomainEventBus(silentLogger);
    const published: { moduleKey: string; on: boolean }[] = [];
    events.subscribe(ModuleSwitched, ({ moduleKey, on }) => {
      published.push({ moduleKey, on });
    });
    const family = await familyWith({ events });
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    const off = await family.app.inject({
      method: "PUT",
      url: `/api/v1/modules/${TASKS_MODULE_KEY}/switch`,
      headers: { ...apiHeaders, cookie: admin.cookie },
      payload: { on: false },
    });

    expect(off.statusCode, off.body).toBe(200);
    expect(off.json()).toEqual({ ...tasks("edit"), on: false });
    expect(published).toEqual([
      { moduleKey: TASKS_MODULE_KEY, on: false },
      { moduleKey: REWARDS_MODULE_KEY, on: false },
    ]);
    expect(auditEntries(family, "module.switched").map((entry) => entry.details)).toEqual([
      { module: TASKS_MODULE_KEY, on: false },
      { module: REWARDS_MODULE_KEY, on: false },
    ]);
    const listed = await family.app.inject({
      method: "GET",
      url: "/api/v1/modules",
      headers: { cookie: admin.cookie },
    });
    expect(listed.json<{ modules: unknown[] }>().modules).toEqual(
      expect.arrayContaining([{ ...tasks("edit"), on: false }, rewards("edit", false)]),
    );
  });

  it("keeps the switch across a restart", async () => {
    const family = await familyWith();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await switchModule(family, admin.cookie, false);
    await family.app.close();

    const restarted = await buildTestApp({
      database: family.database,
      clock: family.clock,
      modules: [...instanceModules, fixtureModule()],
    });
    try {
      expectProblem(
        await restarted.app.inject({
          method: "GET",
          url: listUrl,
          headers: { cookie: admin.cookie },
        }),
        404,
        problemTypes.moduleSwitchedOff,
      );
      const listed = await restarted.app.inject({
        method: "GET",
        url: "/api/v1/modules",
        headers: { cookie: admin.cookie },
      });
      expect(listed.json()).toEqual({
        modules: [
          { key: SHOPPING_LIST_MODULE_KEY, on: true, requires: [], permission: "edit" },
          calendar("edit"),
          { key: CHAT_MODULE_KEY, on: true, requires: [], permission: "edit" },
          tasks("edit"),
          rewards("edit"),
          { key: NOTES_MODULE_KEY, on: true, requires: [], permission: "edit" },
          { key: LOCATION_MODULE_KEY, on: true, requires: [], permission: "edit" },
          { key: DOCUMENTS_MODULE_KEY, on: true, requires: [], permission: "edit" },
          webhooks("edit"),
          { key: FIXTURE_MODULE_KEY, on: false, requires: [], permission: "edit" },
        ],
      });
    } finally {
      await restarted.close();
    }
  });
});

const callFixture = async (
  family: Family,
  route: "view" | "edit",
  cookie: string,
): Promise<InjectResponse> =>
  family.app.inject(
    route === "view"
      ? { method: "GET", url: listUrl, headers: { cookie } }
      : {
          method: "POST",
          url: listUrl,
          headers: { ...apiHeaders, cookie },
          payload: { text: "milk" },
        },
  );

describe("a module route's permission", () => {
  it("lets each role call the routes its default reaches", async () => {
    const family = await familyWith();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });

    expect((await callFixture(family, "edit", parent.cookie)).statusCode).toBe(201);
    expect((await callFixture(family, "view", parent.cookie)).statusCode).toBe(200);
    expect((await callFixture(family, "view", child.cookie)).statusCode).toBe(200);
  });

  it("refuses view on an edit route", async () => {
    const family = await familyWith();
    const child = await family.makeSignedInMember({ role: "child" });
    const refused = await callFixture(family, "edit", child.cookie);
    expectProblem(refused, 403, problemTypes.modulePermissionTooLow);
    expect(refused.json<{ detail: string }>().detail).toBe(
      `The module ${FIXTURE_MODULE_KEY} needs edit; your permission is view.`,
    );
  });

  it("refuses none on every route, admins included", async () => {
    const family = await familyWith({
      modules: [...instanceModules, fixtureModule({ parent: "none", child: "none" })],
    });
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });

    expectProblem(
      await callFixture(family, "view", admin.cookie),
      403,
      problemTypes.modulePermissionTooLow,
    );
    expectProblem(
      await callFixture(family, "view", child.cookie),
      403,
      problemTypes.modulePermissionTooLow,
    );
  });

  it("asks a signed-out caller to sign in", async () => {
    const family = await familyWith();
    expectProblem(
      await family.app.inject({ method: "GET", url: listUrl }),
      401,
      problemTypes.signInRequired,
    );
  });
});

describe("a secret-link route", () => {
  const linkUrl = "/api/v1/fixture-notes/link/s3cret";

  it("answers a signed-out caller, and its handler gets no caller even with a session", async () => {
    const family = await familyWith({ modules: [...instanceModules, fixtureWithSecretLink()] });
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    const signedOut = await family.app.inject({ method: "GET", url: linkUrl });
    expect(signedOut.statusCode, signedOut.body).toBe(200);
    expect(signedOut.json()).toEqual({ signedIn: false });

    const withSession = await family.app.inject({
      method: "GET",
      url: linkUrl,
      headers: { ...apiHeaders, cookie: admin.cookie },
    });
    expect(withSession.statusCode, withSession.body).toBe(200);
    expect(withSession.json()).toEqual({ signedIn: false });
  });

  it("is let through whatever the caller's permission, as its handler checks the secret", async () => {
    const family = await familyWith({
      modules: [...instanceModules, fixtureWithSecretLink({ parent: "none", child: "none" })],
    });
    const child = await family.makeSignedInMember({ role: "child" });

    const response = await family.app.inject({
      method: "GET",
      url: linkUrl,
      headers: { cookie: child.cookie },
    });
    expect(response.statusCode, response.body).toBe(200);
  });

  it("answers 404 module-switched-off while its module is off", async () => {
    const family = await familyWith({ modules: [...instanceModules, fixtureWithSecretLink()] });
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await switchModule(family, admin.cookie, false);

    expectProblem(
      await family.app.inject({ method: "GET", url: linkUrl }),
      404,
      problemTypes.moduleSwitchedOff,
    );
    await switchModule(family, admin.cookie, true);
    expect((await family.app.inject({ method: "GET", url: linkUrl })).statusCode).toBe(200);
  });
});

/** A POST only the native app may call, as the location notice's is. */
const appOnlyRoute = defineRoute({
  method: "post",
  path: "/api/v1/fixture-notes/app-only",
  operationId: "markFixtureNotesAppOnly",
  description: "Answers only the mobile app's session, for tests.",
  module: FIXTURE_MODULE_KEY,
  access: "view",
  appOnly: true,
  responses: { 200: z.strictObject({ client: z.string() }) },
});

describe("an appOnly route", () => {
  it("refuses a browser's session mobile-app-only and lets the app's session through", async () => {
    const module = fixtureModule();
    const family = await familyWith({
      modules: [
        ...instanceModules,
        {
          ...module,
          routes: [
            ...module.routes,
            moduleRoute(appOnlyRoute, (_input, context) => ({
              status: 200,
              body: { client: context.caller?.sessionClient ?? "none" },
            })),
          ],
        },
      ],
    });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const url = appOnlyRoute.path;

    expectProblem(
      await family.app.inject({
        method: "POST",
        url,
        headers: { ...apiHeaders, cookie: parent.cookie },
      }),
      403,
      problemTypes.mobileAppOnly,
    );

    const token = await family.signInApp(parent);
    const fromApp = await family.app.inject({
      method: "POST",
      url,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(fromApp.statusCode, fromApp.body).toBe(200);
    expect(fromApp.json()).toEqual({ client: "app" });
  });
});
