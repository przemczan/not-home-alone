import {
  EVENTS_PATH,
  serverMessageSchema,
  type CreatedInvitation,
  type ServerMessage,
} from "@nothomealone/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import {
  makeFamily,
  setupTokenOf,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";

let family: Family;
let url: string;
const sockets: WebSocket[] = [];

beforeEach(async () => {
  family = await makeFamily();
  await family.app.listen({ host: "127.0.0.1", port: 0 });
  const address = family.app.server.address();
  if (address === null || typeof address === "string") throw new Error("Not listening on a port");
  url = `ws://127.0.0.1:${String(address.port)}`;
});
afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.close();
  await family.close();
});

/** A live-updates socket subscribed to `members-changed`, keeping every message it gets. */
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
   * Subscribes and answers the `members-changed` events that came before the reply: the server
   * answers after anything it sent before, so nothing else is on its way.
   */
  async drain(): Promise<number> {
    const start = this.messages.length;
    this.#socket.send(JSON.stringify({ type: "subscribe", events: ["members-changed"] }));
    while (!this.messages.slice(start).some((message) => message.type === "subscribed")) {
      await new Promise<void>((resolve) => this.#waiters.push(resolve));
    }
    return this.messages
      .splice(0)
      .filter((message) => message.type === "event" && message.event.type === "members-changed")
      .length;
  }
}

async function connect(member: SignedInTestMember): Promise<ChangesSocket> {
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

function request(method: "POST" | "PATCH", path: string, payload: object, cookie?: string) {
  return family.app.inject({
    method,
    url: path,
    headers: { ...apiHeaders, ...(cookie === undefined ? {} : { cookie }) },
    remoteAddress: family.nextAddress(),
    payload,
  });
}

describe("members-changed", () => {
  it("reaches the whole family when someone accepts an invitation", async () => {
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    const adminSocket = await connect(admin);
    const childSocket = await connect(child);
    const invited = await request("POST", "/api/v1/invitations", { role: "child" }, admin.cookie);
    expect(invited.statusCode, invited.body).toBe(201);

    const joined = await request("POST", "/api/v1/invitations/accept", {
      token: setupTokenOf(invited.json<CreatedInvitation>().url),
      username: "joiner",
      displayName: "Joiner",
      password: "the joiner's own pass phrase",
    });

    expect(joined.statusCode, joined.body).toBe(200);
    expect([await adminSocket.drain(), await childSocket.drain()]).toEqual([1, 1]);
  });

  it("goes out when a name changes, not when a member's own language does", async () => {
    await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const childSocket = await connect(child);

    for (const payload of [{ displayName: "Dad" }, { language: "en" }]) {
      const response = await request("PATCH", "/api/v1/account/profile", payload, parent.cookie);
      expect(response.statusCode, response.body).toBe(200);
    }

    expect(await childSocket.drain()).toBe(1);
  });
});
