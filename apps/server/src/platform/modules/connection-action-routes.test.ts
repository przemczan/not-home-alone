import {
  problemTypes,
  type ConnectionWithToken,
  type Notification,
  type NotificationPage,
  type ProblemType,
  type Task,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeFamily, type Family, type SignedInTestMember } from "../../../test/support/members.ts";
import { apiHeaders } from "../../test-support/test-app.ts";

const CONNECTIONS = "/api/v1/integrations/connections";
const NOTIFICATIONS = "/api/v1/integrations/notifications";
const TASKS = "/api/v1/integrations/tasks";
const WASHING = "The washing machine finished";
const HOUR_IN_SECONDS = 60 * 60;

let family: Family;
let admin: SignedInTestMember;
let child: SignedInTestMember;

beforeEach(async () => {
  family = await makeFamily({ apiRateLimit: { limit: 10_000, windowMs: 60_000 } });
  admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  child = await family.makeSignedInMember({ role: "child" });
});
afterEach(async () => {
  await family.close();
});

function asMember(
  member: SignedInTestMember,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  url: string,
  payload?: object,
): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method,
    url,
    headers: { ...apiHeaders, cookie: member.cookie },
    ...(payload === undefined ? {} : { payload }),
  });
}

async function connected(
  abilities: object = { sendNotifications: true, createTasks: true },
): Promise<ConnectionWithToken> {
  const response = await asMember(admin, "POST", CONNECTIONS, {
    name: "Home Assistant",
    abilities,
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json<ConnectionWithToken>();
}

function send(
  { token }: ConnectionWithToken,
  url: string,
  payload: object,
  key?: string,
): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method: "POST",
    url,
    headers: {
      authorization: `Bearer ${token}`,
      ...(key === undefined ? {} : { "idempotency-key": key }),
    },
    payload,
  });
}

async function notificationsOf(member: SignedInTestMember): Promise<readonly Notification[]> {
  const response = await asMember(member, "GET", "/api/v1/notifications");
  return response.json<NotificationPage>().notifications;
}

async function openTasks(): Promise<readonly Task[]> {
  const response = await asMember(admin, "GET", "/api/v1/tasks?view=all");
  return response.json<{ tasks: Task[] }>().tasks;
}

function expectProblem(response: LightMyRequestResponse, status: number, type: ProblemType): void {
  expect(response.json(), response.body).toMatchObject({ status, type });
}

describe("a connection's notification", () => {
  it("reaches the chosen members under the connection's name", async () => {
    const connection = await connected();
    const memberIds = [child.member.id, child.member.id];
    const sent = await send(connection, NOTIFICATIONS, { title: WASHING, memberIds });
    expect(sent.statusCode, sent.body).toBe(204);
    expect(await notificationsOf(child)).toEqual([
      expect.objectContaining({
        type: "connection-message",
        titleKey: "connection-message.title",
        bodyKey: null,
        params: { connectionName: "Home Assistant", title: WASHING, text: "" },
      }),
    ]);
    expect(await notificationsOf(admin)).toEqual([]);

    family.clock.advance({ minutes: 1 });
    await send(connection, NOTIFICATIONS, { title: "Rain", text: "Bring it in", memberIds: null });
    for (const member of [admin, child]) {
      expect((await notificationsOf(member))[0]).toMatchObject({
        bodyKey: "connection-message.body",
        params: { title: "Rain", text: "Bring it in" },
      });
    }
  });

  it("follows each member's settings for messages from connections", async () => {
    const off = await asMember(
      child,
      "PUT",
      "/api/v1/account/notification-settings/types/connection-message",
      { inApp: false, push: false, email: false },
    );
    expect(off.statusCode, off.body).toBeLessThan(300);
    await send(await connected(), NOTIFICATIONS, { title: WASHING, memberIds: null });
    expect(await notificationsOf(child)).toEqual([]);
    expect(await notificationsOf(admin)).toHaveLength(1);
  });

  it("needs its ability, and only members of the family", async () => {
    const body = { title: WASHING, memberIds: null };
    const without = await connected({ createTasks: true });
    expectProblem(
      await send(without, NOTIFICATIONS, body),
      403,
      problemTypes.connectionAbilityNeeded,
    );
    const stranger = [child.member.id, "6f0c7f4e-3f0c-4d52-9d53-0c9f3d1c7a11"];
    expectProblem(
      await send(await connected(), NOTIFICATIONS, { ...body, memberIds: stranger }),
      422,
      problemTypes.validationFailed,
    );
    expect(await notificationsOf(child)).toEqual([]);
  });

  it("is limited to 20 an hour and 100 a day for each connection, repeats aside", async () => {
    const connection = await connected();
    const body = { title: WASHING, memberIds: [child.member.id] };
    const sendTimes = async (times: number): Promise<void> => {
      for (let sent = 0; sent < times; sent += 1) {
        expect((await send(connection, NOTIFICATIONS, body)).statusCode).toBe(204);
      }
    };
    expect((await send(connection, NOTIFICATIONS, body, "first")).statusCode).toBe(204);
    await sendTimes(19);
    const refused = await send(connection, NOTIFICATIONS, body);
    expectProblem(refused, 429, problemTypes.rateLimited);
    expect(refused.headers["retry-after"]).toBe(String(HOUR_IN_SECONDS));
    expect((await send(connection, NOTIFICATIONS, body, "first")).statusCode).toBe(204);
    expect((await send(await connected(), NOTIFICATIONS, body)).statusCode).toBe(204);

    for (let hour = 1; hour < 5; hour += 1) {
      family.clock.advance({ minutes: 60 });
      await sendTimes(20);
    }
    family.clock.advance({ minutes: 60 });
    const overTheDay = await send(connection, NOTIFICATIONS, body);
    expectProblem(overTheDay, 429, problemTypes.rateLimited);
    expect(overTheDay.headers["retry-after"]).toBe(String(19 * HOUR_IN_SECONDS));
  });
});

describe("a connection's task", () => {
  it("shows the connection as who made it and gave it, never a member", async () => {
    const made = await connected();
    const { connection } = made;
    const response = await send(made, TASKS, { title: "Empty it", assigneeId: child.member.id });
    expect(response.statusCode, response.body).toBe(201);
    const { taskId } = response.json<{ taskId: string }>();
    expect(await openTasks()).toEqual([
      expect.objectContaining({
        id: taskId,
        ownerId: connection.id,
        private: false,
        points: 0,
        addedThrough: { id: connection.id, name: "Home Assistant", memberId: null },
      }),
    ]);
    const [given] = await notificationsOf(child);
    expect(given?.type).toBe("tasks.task-given");
    expect(Object.values(given?.params ?? {})).toContain("Home Assistant");

    // It has no owner to delete it, so only a Parent or an admin may.
    const url = `/api/v1/tasks/${taskId}`;
    expect((await asMember(child, "DELETE", url)).statusCode).toBe(403);
    expect((await asMember(admin, "DELETE", url)).statusCode).toBeLessThan(300);
  });

  it("is made once for a repeated key, until a day has passed", async () => {
    const connection = await connected();
    const body = { title: "Empty it" };
    const first = await send(connection, TASKS, body, "washing-1");
    expect((await send(connection, TASKS, body, "washing-1")).json()).toEqual(first.json());
    expect(await openTasks()).toHaveLength(1);
    family.clock.advance({ minutes: 24 * 60 });
    expect((await send(connection, TASKS, body, "washing-1")).statusCode).toBe(201);
    expect(family.database.sqlite.prepare("SELECT id FROM tasks").all()).toHaveLength(2);
  });

  it("needs its ability, Tasks switched on and an assignee who may be given it", async () => {
    const body = { title: "Empty it" };
    const without = await connected({ sendNotifications: true });
    expectProblem(await send(without, TASKS, body), 403, problemTypes.connectionAbilityNeeded);

    const connection = await connected();
    const stranger = { ...body, assigneeId: "6f0c7f4e-3f0c-4d52-9d53-0c9f3d1c7a11" };
    const refused = await send(connection, TASKS, stranger, "stranger");
    expectProblem(refused, 422, problemTypes.assigneeNotAllowed);
    expect(await openTasks()).toEqual([]);
    // A refused request isn't kept, so the same key works once it is put right.
    expect((await send(connection, TASKS, body, "stranger")).statusCode).toBe(201);

    await asMember(admin, "PUT", "/api/v1/modules/tasks/switch", { on: false });
    expectProblem(await send(connection, TASKS, body), 404, problemTypes.moduleSwitchedOff);
  });

  it("is limited to 50 a day for each connection", async () => {
    const connection = await connected();
    for (let made = 0; made < 50; made += 1) {
      expect((await send(connection, TASKS, { title: "Empty it" })).statusCode).toBe(201);
    }
    const refused = await send(connection, TASKS, { title: "Empty it" });
    expectProblem(refused, 429, problemTypes.rateLimited);
    expect(refused.headers["retry-after"]).toBe(String(24 * HOUR_IN_SECONDS));
  });
});
