import {
  barRoutes,
  EVENTS_PATH,
  problemTypes,
  serverMessageSchema,
  type Bar,
} from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { makeFamily, type Family, type SignedInTestMember } from "../../../test/support/members.ts";
import { apiHeaders } from "../../test-support/test-app.ts";

const BAR_URL = barRoutes.getOwnBar.path;

interface Setup {
  readonly family: Family;
  readonly admin: SignedInTestMember;
  readonly child: SignedInTestMember;
}

const families: Family[] = [];
const sockets: WebSocket[] = [];

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.close();
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

async function setup(): Promise<Setup> {
  const family = await makeFamily();
  families.push(family);
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  const child = await family.makeSignedInMember({ role: "child" });
  return { family, admin, child };
}

async function put(family: Family, url: string, member: SignedInTestMember, payload: object) {
  return family.app.inject({
    method: "PUT",
    url,
    headers: { ...apiHeaders, cookie: member.cookie },
    payload,
  });
}

async function pick(
  family: Family,
  member: SignedInTestMember,
  modules: Bar["modules"],
): Promise<void> {
  const response = await put(family, BAR_URL, member, { modules });
  expect(response.statusCode, response.body).toBe(200);
  expect(response.json()).toEqual({ modules });
}

async function pickedBy(family: Family, member: SignedInTestMember): Promise<Bar["modules"]> {
  const response = await family.app.inject({
    method: "GET",
    url: BAR_URL,
    headers: { cookie: member.cookie },
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json<Bar>().modules;
}

/** The types of the live events the member's device hears, once it is subscribed to `bar-changed`. */
async function listen(url: string, member: SignedInTestMember) {
  const socket = new WebSocket(`${url}${EVENTS_PATH}`, {
    headers: { cookie: member.cookie, origin: apiHeaders.origin },
  });
  sockets.push(socket);
  const heard: string[] = [];
  let subscribed: (() => void) | undefined;
  socket.on("message", (data: Buffer) => {
    const message = serverMessageSchema.parse(JSON.parse(data.toString()));
    if (message.type === "event") heard.push(message.event.type);
    if (message.type === "subscribed") subscribed?.();
  });
  await new Promise((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });
  /** Answers what came since the last call: the server replies after anything it sent before. */
  const drain = async (): Promise<readonly string[]> => {
    await new Promise<void>((resolve) => {
      subscribed = resolve;
      socket.send(JSON.stringify({ type: "subscribe", events: ["bar-changed"] }));
    });
    return heard.splice(0);
  };
  await drain();
  return drain;
}

describe("the caller's own bar", () => {
  it("keeps each member's picks in their order, apart from never having chosen", async () => {
    const { family, admin, child } = await setup();
    expect(await pickedBy(family, child)).toBeNull();

    await pick(family, child, ["notes", "tasks", "chat"]);
    await pick(family, child, ["chat", "notes"]);

    expect(await pickedBy(family, child)).toEqual(["chat", "notes"]);
    expect(await pickedBy(family, admin)).toBeNull();

    await pick(family, child, null);
    expect(await pickedBy(family, child)).toBeNull();
  });

  it("keeps and takes a module that is switched off or not open to the member", async () => {
    const { family, admin, child } = await setup();
    await pick(family, child, ["notes", "tasks", "chat"]);

    const switchedOff = await put(family, "/api/v1/modules/notes/switch", admin, { on: false });
    expect(switchedOff.statusCode, switchedOff.body).toBe(200);
    const permissions = await put(family, `/api/v1/members/${child.member.id}/permissions`, admin, {
      permissions: { tasks: "none" },
    });
    expect(permissions.statusCode, permissions.body).toBe(200);

    expect(await pickedBy(family, child)).toEqual(["notes", "tasks", "chat"]);
    await pick(family, child, ["tasks", "notes", "chat"]);
  });

  it.each([
    ["an unknown module", ["notes", "no-such-module"], 404, problemTypes.moduleNotFound],
    ["a module only admins have", ["webhooks"], 404, problemTypes.moduleNotFound],
    ["the same module twice", ["notes", "notes"], 400, problemTypes.validationFailed],
    ["four modules", ["notes", "tasks", "chat", "calendar"], 400, problemTypes.validationFailed],
    ["no module", [], 400, problemTypes.validationFailed],
  ])("refuses %s and keeps the bar as it was", async (_what, modules, status, type) => {
    const { family, admin } = await setup();
    await pick(family, admin, ["calendar"]);

    const response = await put(family, BAR_URL, admin, { modules });

    expect(response.statusCode, response.body).toBe(status);
    expect(response.json<{ type: string }>().type).toBe(type);
    expect(await pickedBy(family, admin)).toEqual(["calendar"]);
  });

  it("answers 401 signed out", async () => {
    const { family } = await setup();
    const response = await family.app.inject({ method: "GET", url: BAR_URL });
    expect(response.statusCode, response.body).toBe(401);
  });

  it("tells only the member's own devices, and only of a change", async () => {
    const { family, admin, child } = await setup();
    await family.app.listen({ host: "127.0.0.1", port: 0 });
    const address = family.app.server.address();
    if (address === null || typeof address === "string") throw new Error("Not listening on a port");
    const url = `ws://127.0.0.1:${String(address.port)}`;
    const childHears = await listen(url, child);
    const adminHears = await listen(url, admin);

    await pick(family, child, ["notes", "chat"]);
    expect(await childHears()).toEqual(["bar-changed"]);

    await pick(family, child, ["notes", "chat"]);
    expect(await childHears()).toEqual([]);

    await pick(family, child, null);
    expect(await childHears()).toEqual(["bar-changed"]);
    expect(await adminHears()).toEqual([]);
  });
});
