import { readFile } from "node:fs/promises";
import {
  EVENTS_PATH,
  notificationsRoutes,
  problemMediaType,
  problemTypes,
  serverMessageSchema,
  type Notification,
  type NotificationPage,
  type ProblemType,
  type ServerMessage,
} from "@nothomealone/contracts";
import { openApiFiles } from "@nothomealone/contracts/openapi-files";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { z } from "zod";
import {
  composedFixtureModule,
  FIXTURE_MODULE_KEY,
  NOTE_ADDED_NOTIFICATION,
  noteAddedNotification,
  type ComposedFixtureModule,
} from "../../../test/fixture-module/index.ts";
import { makeFamily, type Family, type SignedInTestMember } from "../../../test/support/members.ts";
import { modules as instanceModules } from "../../modules.ts";
import { apiHeaders } from "../../test-support/test-app.ts";

/** The part of an OpenAPI document the test reads: each path's operations by method. */
const openApiPaths = z.object({
  paths: z.record(z.string(), z.record(z.string(), z.object({ operationId: z.string() }))),
});

const LIST_URL = notificationsRoutes.listNotifications.path;
const COUNT_URL = notificationsRoutes.countUnreadNotifications.path;
const READ_ALL_URL = notificationsRoutes.markAllNotificationsRead.path;

function readUrl(notificationId: string): string {
  return notificationsRoutes.markNotificationRead.path.replace(":notificationId", notificationId);
}

interface Setup {
  readonly family: Family;
  readonly fixture: ComposedFixtureModule;
  readonly admin: SignedInTestMember;
  readonly parent: SignedInTestMember;
  readonly child: SignedInTestMember;
}

const families: Family[] = [];
const sockets: WebSocket[] = [];

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.close();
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
  return { family, fixture, admin, parent, child };
}

async function notify(
  { fixture }: Setup,
  members: readonly SignedInTestMember[],
  itemId = "note-1",
): Promise<void> {
  await fixture.notifications().notify({
    type: NOTE_ADDED_NOTIFICATION,
    recipients: { kind: "members", memberIds: members.map((each) => each.member.id) },
    itemId,
    params: { text: "Milk" },
    link: "/fixture-notes/note-1",
  });
}

async function get(family: Family, url: string, member?: SignedInTestMember) {
  return family.app.inject({
    method: "GET",
    url,
    headers: member === undefined ? {} : { cookie: member.cookie },
  });
}

async function put(family: Family, url: string, member?: SignedInTestMember, payload?: object) {
  return family.app.inject({
    method: "PUT",
    url,
    headers: member === undefined ? apiHeaders : { ...apiHeaders, cookie: member.cookie },
    ...(payload === undefined ? {} : { payload }),
  });
}

async function listOf(
  family: Family,
  member: SignedInTestMember,
): Promise<readonly Notification[]> {
  const response = await get(family, LIST_URL, member);
  expect(response.statusCode, response.body).toBe(200);
  return response.json<NotificationPage>().notifications;
}

async function countOf(family: Family, member: SignedInTestMember): Promise<number> {
  const response = await get(family, COUNT_URL, member);
  expect(response.statusCode, response.body).toBe(200);
  return response.json<{ count: number }>().count;
}

function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

async function switchFixture(context: Setup, on: boolean): Promise<void> {
  const response = await put(
    context.family,
    `/api/v1/modules/${FIXTURE_MODULE_KEY}/switch`,
    context.admin,
    {
      on,
    },
  );
  expect(response.statusCode, response.body).toBe(200);
}

async function setPermission(
  context: Setup,
  target: SignedInTestMember,
  permission: string,
): Promise<void> {
  const response = await put(
    context.family,
    `/api/v1/members/${target.member.id}/permissions`,
    context.admin,
    { permissions: { [FIXTURE_MODULE_KEY]: permission } },
  );
  expect(response.statusCode, response.body).toBe(200);
}

describe("the notifications routes", () => {
  it("list and count what a module sends through its port, to each recipient only", async () => {
    const context = await setup();
    const { family, parent, child, admin } = context;

    await notify(context, [parent, child]);

    expect(await listOf(family, parent)).toEqual([
      {
        id: expect.any(String),
        type: NOTE_ADDED_NOTIFICATION,
        moduleKey: FIXTURE_MODULE_KEY,
        itemId: "note-1",
        namespace: FIXTURE_MODULE_KEY,
        titleKey: noteAddedNotification.titleKey,
        bodyKey: noteAddedNotification.bodyKey,
        params: { text: "Milk" },
        link: "/fixture-notes/note-1",
        createdAt: family.clock.now().toISOString(),
        readAt: null,
      },
    ]);
    expect(await countOf(family, parent)).toBe(1);
    expect(await countOf(family, child)).toBe(1);
    expect(await listOf(family, admin)).toEqual([]);
    expect(await countOf(family, admin)).toBe(0);
  });

  it("refuses a type the module didn't declare at once", async () => {
    const context = await setup();

    expect(() =>
      context.fixture.notifications().notify({
        type: `${FIXTURE_MODULE_KEY}.unknown`,
        recipients: { kind: "members", memberIds: [context.parent.member.id] },
      }),
    ).toThrow(/unknown/);
  });

  it("leave out a switched-off module's notifications, and show them again once it is on", async () => {
    const context = await setup();
    const { family, parent } = context;
    await notify(context, [parent]);

    await switchFixture(context, false);
    expect(await listOf(family, parent)).toEqual([]);
    expect(await countOf(family, parent)).toBe(0);
    // Sent while off: nobody gets it.
    await notify(context, [parent], "note-2");

    await switchFixture(context, true);
    expect((await listOf(family, parent)).map((each) => each.itemId)).toEqual(["note-1"]);
    expect(await countOf(family, parent)).toBe(1);
  });

  it("leave out a module's notifications for a member with none on it, and only for them", async () => {
    const context = await setup();
    const { family, parent, child } = context;
    await notify(context, [parent, child]);

    await setPermission(context, child, "none");
    expect(await listOf(family, child)).toEqual([]);
    expect(await countOf(family, child)).toBe(0);
    expect(await countOf(family, parent)).toBe(1);

    await setPermission(context, child, "view");
    expect(await listOf(family, child)).toHaveLength(1);
    expect(await countOf(family, child)).toBe(1);
  });

  it("page with a cursor, and refuse a cursor the list never answered", async () => {
    const context = await setup();
    const { family, parent } = context;
    for (let index = 0; index < 31; index += 1) {
      await notify(context, [parent], `note-${String(index)}`);
      family.clock.advance({ minutes: 1 });
    }

    const first = (await get(family, LIST_URL, parent)).json<NotificationPage>();
    expect(first.notifications).toHaveLength(30);
    expect(first.notifications[0]?.itemId).toBe("note-30");
    const second = await get(
      family,
      `${LIST_URL}?cursor=${encodeURIComponent(first.nextCursor ?? "")}`,
      parent,
    );
    expect(second.json<NotificationPage>()).toEqual({
      notifications: [expect.objectContaining({ itemId: "note-0" })],
      nextCursor: null,
    });

    expectProblem(
      await get(family, `${LIST_URL}?cursor=made-up`, parent),
      400,
      problemTypes.badRequest,
    );
  });

  it("mark one of the caller's notifications read, and answer not-found for another member's", async () => {
    const context = await setup();
    const { family, parent, child } = context;
    await notify(context, [parent, child]);
    const [parents] = await listOf(family, parent);
    const [childs] = await listOf(family, child);
    if (parents === undefined || childs === undefined) throw new Error("No notification arrived");

    expectProblem(await put(family, readUrl(childs.id), parent), 404, problemTypes.notFound);
    expectProblem(
      await put(family, readUrl(crypto.randomUUID()), parent),
      404,
      problemTypes.notFound,
    );
    expectProblem(
      await put(family, readUrl("not-a-uuid"), parent),
      400,
      problemTypes.validationFailed,
    );
    expect(await countOf(family, child)).toBe(1);

    const readAt = family.clock.now().toISOString();
    expect((await put(family, readUrl(parents.id), parent)).statusCode).toBe(204);
    family.clock.advance({ minutes: 5 });
    expect((await put(family, readUrl(parents.id), parent)).statusCode).toBe(204);

    expect(await listOf(family, parent)).toEqual([{ ...parents, readAt }]);
    expect(await countOf(family, parent)).toBe(0);
  });

  it("mark read every notification up to until, leaving one that arrived after unread", async () => {
    const context = await setup();
    const { family, parent, child } = context;
    await notify(context, [parent, child], "note-1");
    const until = family.clock.now().toISOString();
    family.clock.advance({ minutes: 1 });
    await notify(context, [parent], "note-2");

    const response = await put(family, READ_ALL_URL, parent, { until });

    expect(response.statusCode, response.body).toBe(204);
    expect((await listOf(family, parent)).map((each) => [each.itemId, each.readAt])).toEqual([
      ["note-2", null],
      ["note-1", family.clock.now().toISOString()],
    ]);
    expect(await countOf(family, child)).toBe(1);
    expectProblem(
      await put(family, READ_ALL_URL, parent, { until: "yesterday" }),
      400,
      problemTypes.validationFailed,
    );
  });

  it("leave a switched-off module's notifications unread when marking all read", async () => {
    const context = await setup();
    const { family, parent } = context;
    await notify(context, [parent]);
    await switchFixture(context, false);

    const until = family.clock.now().toISOString();
    expect((await put(family, READ_ALL_URL, parent, { until })).statusCode).toBe(204);

    await switchFixture(context, true);
    expect(await countOf(family, parent)).toBe(1);
  });

  it.each([
    ["GET", LIST_URL],
    ["GET", COUNT_URL],
    ["PUT", readUrl("8f4c4f3e-6a43-4d0c-9a6f-2f8f3f1d2c4b")],
    ["PUT", READ_ALL_URL],
  ] as const)("answer %s %s signed out with 401", async (method, url) => {
    const context = await setup();

    const response =
      method === "GET"
        ? await get(context.family, url)
        : await put(context.family, url, undefined, { until: new Date().toISOString() });

    expectProblem(response, 401, problemTypes.signInRequired);
  });

  it("are in the committed OpenAPI file", async () => {
    const committed = openApiPaths.parse(JSON.parse(await readFile(openApiFiles.v1, "utf8")));

    expect(
      Object.values(notificationsRoutes).map(
        (route) =>
          committed.paths[route.path.replace(/:(\w+)/g, "{$1}")]?.[route.method]?.operationId,
      ),
    ).toEqual(Object.values(notificationsRoutes).map((route) => route.operationId));
  });
});

/** A live-updates socket subscribed to `notifications-changed`, keeping every message it gets. */
class ChangesSocket {
  readonly messages: ServerMessage[] = [];
  readonly #socket: WebSocket;
  #waiters: (() => void)[] = [];

  constructor(socket: WebSocket) {
    this.#socket = socket;
    socket.on("message", (data: Buffer) => {
      this.messages.push(serverMessageSchema.parse(JSON.parse(data.toString())));
      for (const wake of this.#waiters.splice(0)) wake();
    });
  }

  /**
   * Subscribes and answers the `notifications-changed` events that came before the reply: the
   * server answers after anything it sent before, so nothing else is on its way.
   */
  async drain(): Promise<number> {
    const start = this.messages.length;
    this.#socket.send(JSON.stringify({ type: "subscribe", events: ["notifications-changed"] }));
    while (!this.messages.slice(start).some((message) => message.type === "subscribed")) {
      await new Promise<void>((resolve) => this.#waiters.push(resolve));
    }
    const received = this.messages.splice(0);
    return received.filter(
      (message) => message.type === "event" && message.event.type === "notifications-changed",
    ).length;
  }
}

async function connect(url: string, member: SignedInTestMember): Promise<ChangesSocket> {
  const socket = new WebSocket(`${url}${EVENTS_PATH}`, {
    headers: { cookie: member.cookie, origin: apiHeaders.origin },
  });
  sockets.push(socket);
  await new Promise((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });
  const changes = new ChangesSocket(socket);
  await changes.drain();
  return changes;
}

describe("notifications-changed", () => {
  it("reaches only the members whose notifications changed", async () => {
    const context = await setup();
    const { family, fixture, parent, child, admin } = context;
    await family.app.listen({ host: "127.0.0.1", port: 0 });
    const address = family.app.server.address();
    if (address === null || typeof address === "string") throw new Error("Not listening on a port");
    const url = `ws://127.0.0.1:${String(address.port)}`;
    const parentSocket = await connect(url, parent);
    const childSocket = await connect(url, child);
    const adminSocket = await connect(url, admin);

    // A notification arrived.
    await notify(context, [parent]);
    expect([
      await parentSocket.drain(),
      await childSocket.drain(),
      await adminSocket.drain(),
    ]).toEqual([1, 0, 0]);

    // One was read.
    const [notification] = await listOf(family, parent);
    expect((await put(family, readUrl(notification?.id ?? ""), parent)).statusCode).toBe(204);
    expect([await parentSocket.drain(), await childSocket.drain()]).toEqual([1, 0]);

    // All were read; nothing left unread changes nothing.
    await notify(context, [child], "note-2");
    expect(await childSocket.drain()).toBe(1);
    await put(family, READ_ALL_URL, child, { until: family.clock.now().toISOString() });
    await put(family, READ_ALL_URL, parent, { until: family.clock.now().toISOString() });
    expect([await parentSocket.drain(), await childSocket.drain()]).toEqual([0, 1]);

    // The item's notifications were withdrawn.
    fixture.notifications().withdraw({ moduleKey: FIXTURE_MODULE_KEY, itemId: "note-2" });
    fixture.notifications().withdraw({ moduleKey: FIXTURE_MODULE_KEY, itemId: "note-2" });
    expect([
      await parentSocket.drain(),
      await childSocket.drain(),
      await adminSocket.drain(),
    ]).toEqual([0, 1, 0]);
    expect(await listOf(family, child)).toEqual([]);
  });

  it("goes out when a module marks the member's items read, and only when one changed", async () => {
    const context = await setup();
    const { family, fixture, parent, child } = context;
    await family.app.listen({ host: "127.0.0.1", port: 0 });
    const address = family.app.server.address();
    if (address === null || typeof address === "string") throw new Error("Not listening on a port");
    const url = `ws://127.0.0.1:${String(address.port)}`;
    const parentSocket = await connect(url, parent);
    const childSocket = await connect(url, child);
    await notify(context, [parent, child]);
    expect([await parentSocket.drain(), await childSocket.drain()]).toEqual([1, 1]);
    const markRead = (itemIds: readonly string[]) => {
      fixture
        .notifications()
        .markRead({ moduleKey: FIXTURE_MODULE_KEY, itemIds, memberId: parent.member.id });
    };

    markRead(["note-1"]);
    expect([await parentSocket.drain(), await childSocket.drain()]).toEqual([1, 0]);
    expect(await countOf(family, parent)).toBe(0);
    expect(await countOf(family, child)).toBe(1);

    // Already read, no such item, or none at all: nothing changed, so nothing goes out.
    markRead(["note-1"]);
    markRead(["note-2"]);
    markRead([]);
    expect([await parentSocket.drain(), await childSocket.drain()]).toEqual([0, 0]);
  });
});
