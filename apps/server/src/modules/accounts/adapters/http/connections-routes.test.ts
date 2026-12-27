import { once } from "node:events";
import {
  EVENTS_PATH,
  isModuleRoute,
  problemTypes,
  routeTable,
  SESSION_ENDED_CLOSE_CODE,
  type Connection,
  type ConnectionWithToken,
  type ProblemType,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { auditEntries, auditRows } from "../../../../../test/support/audit.ts";
import {
  makeFamily,
  sha256,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";

const CONNECTIONS = "/api/v1/integrations/connections";
const THIS_CONNECTION = "/api/v1/integrations/this-connection";

let family: Family;
let admin: SignedInTestMember;

beforeEach(async () => {
  family = await makeFamily({ apiRateLimit: { limit: 10_000, windowMs: 60_000 } });
  admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
});
afterEach(async () => {
  await family.close();
});

function asMember(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  url: string,
  payload?: Record<string, unknown>,
  member = admin,
): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method,
    url,
    headers: { ...apiHeaders, cookie: member.cookie },
    ...(payload === undefined ? {} : { payload }),
  });
}

function withToken(url: string, token: string): Promise<LightMyRequestResponse> {
  return family.app.inject({ method: "GET", url, headers: { authorization: `Bearer ${token}` } });
}

async function made(payload: Record<string, unknown> = {}): Promise<ConnectionWithToken> {
  const response = await asMember("POST", CONNECTIONS, { name: "Home Assistant", ...payload });
  expect(response.statusCode, response.body).toBe(201);
  return response.json<ConnectionWithToken>();
}

async function madeItem(url: string, fields: Record<string, unknown>): Promise<string> {
  const response = await asMember("POST", url, fields);
  expect(response.statusCode, response.body).toBe(201);
  return response.json<{ id: string }>().id;
}

function madeTask(fields: Record<string, unknown>): Promise<string> {
  return madeItem("/api/v1/tasks", fields);
}

function expectProblem(response: LightMyRequestResponse, status: number, type: ProblemType): void {
  expect(response.json(), response.body).toMatchObject({ status, type });
}

describe("managing connections", () => {
  it("makes one with view on its modules and no ability, and lists it without its token", async () => {
    const { connection, token } = await made();
    expect(connection).toMatchObject({
      kind: "integration-session",
      name: "Home Assistant",
      madeBy: admin.member.id,
      memberId: null,
      lastUsedAt: null,
      modules: [
        { key: "calendar", permission: "view" },
        { key: "shopping-list", permission: "view" },
        { key: "tasks", permission: "view" },
      ],
      abilities: { sendNotifications: false, createTasks: false, knowWhoIsHome: false },
    });

    expect((await withToken(THIS_CONNECTION, token)).statusCode).toBe(200);
    const listed = await asMember("GET", CONNECTIONS);
    expect(listed.body).not.toContain(token);
    expect(listed.json<{ connections: Connection[] }>().connections).toEqual([
      { ...connection, lastUsedAt: family.clock.now().toISOString() },
    ]);
  });

  it("keeps only the token's hash, in the database and out of the audit log", async () => {
    const { token } = await made();
    const stored = family.database.sqlite.prepare("SELECT * FROM connection_tokens").all();
    expect(stored).toHaveLength(1);
    expect(JSON.stringify([stored, auditRows(family)])).not.toContain(token);
    expect(stored).not.toContainEqual(
      expect.objectContaining({ token_hash: Buffer.from(token, "utf8") }),
    );
  });

  it("refuses creating tasks without view on Tasks, when made and when changed", async () => {
    const reach = { modules: { tasks: "none" }, abilities: { createTasks: true } };
    const type = problemTypes.createTasksNeedsTasks;
    expectProblem(await asMember("POST", CONNECTIONS, { name: "Script", ...reach }), 400, type);

    const { connection } = await made({ abilities: { createTasks: true } });
    const url = `${CONNECTIONS}/${connection.id}`;
    expectProblem(await asMember("PATCH", url, { modules: { tasks: "none" } }), 400, type);
    const changed = await asMember("PATCH", url, { name: "Kitchen" });
    expect(changed.json()).toMatchObject({ name: "Kitchen", abilities: { createTasks: true } });
  });

  it("is for admins with a recent sign-in only", async () => {
    const { connection } = await made();
    const parent = await family.makeSignedInMember({ role: "parent" });
    expectProblem(
      await asMember("GET", CONNECTIONS, undefined, parent),
      403,
      problemTypes.forbidden,
    );
    family.clock.advance({ minutes: 11 });
    expectProblem(
      await asMember("DELETE", `${CONNECTIONS}/${connection.id}`),
      403,
      problemTypes.recentSignInRequired,
    );
  });

  it("ends a replaced token and an ended connection at once, and records each change", async () => {
    const { connection, token } = await made();
    const url = `${CONNECTIONS}/${connection.id}`;
    await asMember("PATCH", url, { modules: { calendar: "none" } });
    const replaced = (await asMember("POST", `${url}/token`)).json<ConnectionWithToken>();
    expect((await withToken(THIS_CONNECTION, token)).statusCode).toBe(401);
    expect((await withToken(THIS_CONNECTION, replaced.token)).statusCode).toBe(200);

    expect((await asMember("DELETE", url)).statusCode).toBe(204);
    expect((await withToken(THIS_CONNECTION, replaced.token)).statusCode).toBe(401);
    expectProblem(await asMember("DELETE", url), 404, problemTypes.notFound);
    expect(
      auditEntries(family)
        .map((entry) => entry.type)
        .filter((type) => type.startsWith("connection.")),
    ).toEqual([
      "connection.made",
      "connection.changed",
      "connection.token-replaced",
      "connection.ended",
    ]);
  });
});

describe("a member's assistant", () => {
  it("is listed and ended by an admin, but never changed, and its token opens no route", async () => {
    const { sqlite } = family.database;
    const token = "assistant-token";
    const now = family.clock.now().getTime();
    const { familyId } = family;
    const memberId = admin.member.id;
    sqlite
      .prepare(
        "INSERT INTO connections (id, family_id, kind, name, made_by, member_id, created_at) VALUES ('claude', ?, 'assistant', 'Claude', ?, ?, ?)",
      )
      .run(familyId, memberId, memberId, now);
    sqlite
      .prepare(
        "INSERT INTO connection_tokens (token_hash, family_id, connection_id, kind, created_at) VALUES (?, ?, 'claude', 'assistant-access', ?)",
      )
      .run(sha256(token), familyId, now);

    expectProblem(await withToken(THIS_CONNECTION, token), 401, problemTypes.signInRequired);
    // The same token as an integration session's opens it, so the kind alone refused it above.
    const openWith = (kind: string): void => {
      sqlite.prepare("UPDATE connection_tokens SET kind = ?").run(kind);
    };
    openWith("integration-session");
    expect((await withToken(THIS_CONNECTION, token)).statusCode).toBe(200);
    openWith("assistant-access");

    const listed = (await asMember("GET", CONNECTIONS)).json<{ connections: Connection[] }>();
    expect(listed.connections).toMatchObject([{ id: "claude", kind: "assistant", memberId }]);
    const url = `${CONNECTIONS}/claude`;
    for (const refused of [
      await asMember("PATCH", url, { name: "Mine" }),
      await asMember("POST", `${url}/token`),
    ]) {
      expectProblem(refused, 404, problemTypes.notFound);
    }
    expect((await asMember("DELETE", url)).statusCode).toBe(204);
    expect(sqlite.prepare("SELECT * FROM connection_tokens").all()).toEqual([]);
  });
});

describe("what an integration session may call", () => {
  it("answers it the family's members by id, name and colour only", async () => {
    const { token } = await made();
    const response = await withToken("/api/v1/integrations/members", token);
    const { members } = response.json<{ members: object[] }>();
    expect(members.map((member) => Object.keys(member))).toEqual([
      ["id", "displayName", "colour", "customColour"],
    ]);
  });

  it("is refused by every route not opened to it, the public ones and an admin's included", async () => {
    const { token } = await made({
      abilities: { sendNotifications: true, createTasks: true, knowWhoIsHome: true },
    });
    const closed = routeTable.filter(
      (route) =>
        route.access !== "connection" &&
        !(isModuleRoute(route) && route.openToConnections === true),
    );
    const answers = await Promise.all(
      closed.map(async (route) => {
        const response = await family.app.inject({
          method: route.method === "head" ? "HEAD" : route.method,
          url: route.path.replaceAll(/:\w+/g, "x"),
          // The upload routes answer 412 before anything else without the tus version.
          headers: { authorization: `Bearer ${token}`, "tus-resumable": "1.0.0" },
        });
        // A HEAD has no body to name the problem in.
        const refused =
          response.statusCode === 403 &&
          (route.method === "head" || response.body.includes(problemTypes.notForConnections));
        return refused ? undefined : `${route.operationId}: ${String(response.statusCode)}`;
      }),
    );
    expect(answers.filter((answer) => answer !== undefined)).toEqual([]);
  });

  it("answers it shared tasks only, with what they were made through", async () => {
    const { connection, token } = await made();
    const shared = await madeTask({ title: "Bins" });
    const secret = await madeTask({ title: "Surprise party", private: true });
    family.database.sqlite
      .prepare(
        "INSERT INTO made_through (family_id, module_key, item_id, added_through) VALUES (?, 'tasks', ?, ?)",
      )
      .run(family.familyId, shared, connection.id);

    const listed = await withToken("/api/v1/tasks?view=all", token);
    expect(listed.json<{ tasks: object[] }>().tasks).toEqual([
      expect.objectContaining({
        id: shared,
        addedThrough: { id: connection.id, name: "Home Assistant", memberId: null },
      }),
    ]);
    expect((await withToken(`/api/v1/tasks/${shared}`, token)).statusCode).toBe(200);
    expectProblem(await withToken(`/api/v1/tasks/${secret}`, token), 404, problemTypes.notFound);
    for (const id of [shared, secret]) {
      await asMember("PUT", `/api/v1/tasks/${id}/done`);
    }
    const completed = await withToken("/api/v1/tasks?view=completed", token);
    expect(completed.json<{ tasks: { id: string }[] }>().tasks.map(({ id }) => id)).toEqual([
      shared,
    ]);
    expectProblem(
      await withToken("/api/v1/tasks?view=mine", token),
      403,
      problemTypes.notForConnections,
    );
  });

  it("answers it shared events only, with no title of a place's link and nothing a member's own", async () => {
    const { token } = await made();
    const linked = await madeTask({ title: "Pool behind the school" });
    const day = { allDay: true, start: "2026-03-10", end: "2026-03-10" };
    const shared = await madeItem("/api/v1/calendar/events", {
      title: "Swimming",
      placeLink: { module: "tasks", itemId: linked },
      ...day,
    });
    const secret = await madeItem("/api/v1/calendar/events", {
      title: "Surprise party",
      private: true,
      ...day,
    });
    const range = "/api/v1/calendar/occurrences?from=2026-03-09&to=2026-03-11";

    const listed = await withToken(range, token);
    const placeLink = { state: "not-available", module: "tasks" };
    expect(listed.json<{ occurrences: object[] }>().occurrences).toEqual([
      expect.objectContaining({ eventId: shared, placeLink }),
    ]);
    const opened = await withToken(`/api/v1/calendar/events/${shared}`, token);
    expect(opened.json(), opened.body).toMatchObject({ id: shared, placeLink });
    expectProblem(
      await withToken(`/api/v1/calendar/events/${secret}`, token),
      404,
      problemTypes.notFound,
    );
    for (const filter of ["outside=true", "takingPart=true"]) {
      const refused = await withToken(`${range}&${filter}`, token);
      expectProblem(refused, 403, problemTypes.notForConnections);
    }
  });

  it("answers it shared shopping lists only, none pinned", async () => {
    const { token } = await made();
    const lists = "/api/v1/shopping-list/lists";
    const shared = await madeItem(lists, { name: "Groceries" });
    const secret = await madeItem(lists, { name: "Presents", private: true });
    expect((await asMember("PUT", `${lists}/${shared}/pinned`)).statusCode).toBeLessThan(300);

    const listed = (await withToken(lists, token)).json<{ lists: { id: string }[] }>().lists;
    expect(listed.map(({ id }) => id)).toContain(shared);
    expect(listed.map(({ id }) => id)).not.toContain(secret);
    const opened = await withToken(`${lists}/${shared}`, token);
    expect(opened.json(), opened.body).toMatchObject({ list: { id: shared, pinned: false } });
    expectProblem(await withToken(`${lists}/${secret}`, token), 404, problemTypes.notFound);
  });

  it("is refused an open route without view on its module, or with the module off", async () => {
    const { connection, token } = await made();
    const url = "/api/v1/tasks?view=all";
    const switchTasks = async (on: boolean): Promise<void> => {
      const response = await asMember("PUT", "/api/v1/modules/tasks/switch", { on });
      expect(response.statusCode, response.body).toBeLessThan(300);
    };
    await switchTasks(false);
    expectProblem(await withToken(url, token), 404, problemTypes.moduleSwitchedOff);
    await switchTasks(true);
    expect((await withToken(url, token)).statusCode).toBe(200);
    await asMember("PATCH", `${CONNECTIONS}/${connection.id}`, { modules: { tasks: "none" } });
    expectProblem(await withToken(url, token), 403, problemTypes.modulePermissionTooLow);
  });

  it("refuses a member the routes of a connection", async () => {
    expectProblem(await asMember("GET", THIS_CONNECTION), 403, problemTypes.forbidden);
  });
});

describe("an integration session's live events", () => {
  const type = "tasks.task-done";

  it("get shared changes of the modules it may view, until it loses them or ends", async () => {
    const { connection, token } = await made();
    const shared = await madeTask({ title: "Bins" });
    const secret = await madeTask({ title: "Surprise party", private: true });
    await family.app.listen({ host: "127.0.0.1", port: 0 });
    const address = family.app.server.address();
    if (address === null || typeof address === "string") throw new Error("Not listening on a port");
    const socket = new WebSocket(`ws://127.0.0.1:${String(address.port)}${EVENTS_PATH}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    const messages: string[] = [];
    socket.on("message", (data: Buffer) => messages.push(data.toString()));
    await once(socket, "open");
    // How many events of done tasks came. A subscribe is answered after anything sent before it, so
    // its answer ends each wait.
    const received = async (): Promise<number> => {
      const from = messages.length;
      socket.send(JSON.stringify({ type: "subscribe", events: [type, "members-changed"] }));
      while (!messages.slice(from).some((text) => text.includes('"subscribed"'))) {
        await once(socket, "message");
      }
      return messages.filter((text) => text.includes(`"event":{"type":"${type}"`)).length;
    };
    const markDone = async (taskId: string): Promise<void> => {
      expect((await asMember("PUT", `/api/v1/tasks/${taskId}/done`)).statusCode).toBe(200);
    };

    expect(await received()).toBe(0);
    await markDone(shared);
    expect(await received()).toBe(1);
    // A private item's change goes to its owner alone, and a platform event to members alone.
    await markDone(secret);
    family.app.eventStream.publishPlatform({ type: "members-changed" }, { kind: "everyone" });
    expect(await received()).toBe(1);
    expect(messages.some((text) => text.includes('"event":{"type":"members-changed"'))).toBe(false);

    const url = `${CONNECTIONS}/${connection.id}`;
    await asMember("PATCH", url, { modules: { tasks: "none" } });
    await markDone(await madeTask({ title: "Dishes" }));
    expect(await received()).toBe(1);

    const closed = once(socket, "close");
    await asMember("DELETE", url);
    expect((await closed)[0]).toBe(SESSION_ENDED_CLOSE_CODE);
  });
});
