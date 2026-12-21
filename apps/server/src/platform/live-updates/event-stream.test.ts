import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { connect as connectTcp } from "node:net";
import {
  EVENTS_PATH,
  SESSION_ENDED_CLOSE_CODE,
  serverMessageSchema,
  type ClientMessage,
  type LiveEvent,
  type ServerMessage,
} from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { ZodError } from "zod";
import {
  composedFixtureModule,
  FIXTURE_MODULE_KEY,
  fixtureRoutes,
  noteAddedEvent,
  noteTypingEvent,
  type ComposedFixtureModule,
} from "../../../test/fixture-module/index.ts";
import {
  makeFamily,
  sessionCookieHeader,
  type Family,
  type FamilyOptions,
  type SignedInTestMember,
} from "../../../test/support/members.ts";
import { modules as instanceModules } from "../../modules.ts";
import { apiHeaders, TEST_APP_REDIRECT_URI } from "../../test-support/test-app.ts";
import type { RoleDefaults } from "../modules/module-definition.ts";

const ORIGIN = apiHeaders.origin;
const SUBSCRIBED_TYPES = [noteAddedEvent.type, "module-switched", "permissions-changed"];

type Subscribed = Extract<ServerMessage, { type: "subscribed" }>;

/** A live-updates socket that keeps every message it gets, for the test to wait on. */
class TestSocket {
  readonly messages: ServerMessage[] = [];
  readonly closed: Promise<number>;
  readonly #socket: WebSocket;
  #waiters: (() => void)[] = [];

  constructor(socket: WebSocket) {
    this.#socket = socket;
    socket.on("message", (data: Buffer) => {
      this.messages.push(serverMessageSchema.parse(JSON.parse(data.toString())));
      for (const wake of this.#waiters.splice(0)) wake();
    });
    this.closed = new Promise((resolve) => {
      socket.on("close", (code) => {
        resolve(code);
      });
    });
  }

  send(message: ClientMessage | string): void {
    this.#socket.send(typeof message === "string" ? message : JSON.stringify(message));
  }

  close(): void {
    this.#socket.close();
  }

  /** Waits until `count` messages have come, and answers them all. */
  async received(count: number): Promise<readonly ServerMessage[]> {
    while (this.messages.length < count) {
      await new Promise<void>((resolve) => this.#waiters.push(resolve));
    }
    return this.messages;
  }

  /**
   * Subscribes and answers the `subscribed` reply with the events replayed after it. Live events
   * that came before the reply stay in `messages`.
   */
  async subscribe(
    events: readonly string[] = SUBSCRIBED_TYPES,
    resume?: { readonly streamId: string; readonly sequence: number },
  ): Promise<{ readonly subscribed: Subscribed; readonly events: readonly LiveEvent[] }> {
    const start = this.messages.length;
    this.send({
      type: "subscribe",
      events: [...events],
      ...(resume === undefined ? {} : { resume }),
    });
    // The reply and any replay are sent in one run; a second subscribe's reply marks their end.
    this.send({ type: "subscribe", events: [...events] });
    let replies = this.#subscribedSince(start);
    while (replies.length < 2) {
      await this.received(this.messages.length + 1);
      replies = this.#subscribedSince(start);
    }
    const [first = 0, second = 0] = replies;
    const subscribed = this.messages[first];
    if (subscribed?.type !== "subscribed") throw new Error("No subscribed reply");
    const replayed = liveEvents(this.messages.slice(first + 1, second));
    this.messages.splice(first);
    return { subscribed, events: replayed };
  }

  /**
   * The events received since the last drain: a subscribe, answered after anything the server
   * sent before it, marks that nothing else is on its way.
   */
  async drain(): Promise<readonly LiveEvent[]> {
    await this.subscribe();
    return liveEvents(this.messages.splice(0));
  }

  #subscribedSince(start: number): readonly number[] {
    return this.messages.flatMap((message, index) =>
      index >= start && message.type === "subscribed" ? [index] : [],
    );
  }
}

function liveEvents(messages: readonly ServerMessage[]): readonly LiveEvent[] {
  return messages.flatMap((message) => (message.type === "event" ? [message.event] : []));
}

const families: Family[] = [];
const sockets: TestSocket[] = [];

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.close();
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

interface Listening {
  readonly family: Family;
  readonly fixture: ComposedFixtureModule;
  readonly url: string;
}

async function listening(
  roleDefaults?: RoleDefaults,
  options: Omit<FamilyOptions, "modules"> = {},
): Promise<Listening> {
  const fixture = composedFixtureModule(roleDefaults);
  const family = await makeFamily({ modules: [...instanceModules, fixture.create], ...options });
  families.push(family);
  await family.app.listen({ host: "127.0.0.1", port: 0 });
  const address = family.app.server.address();
  if (address === null || typeof address === "string") throw new Error("Not listening on a port");
  return { family, fixture, url: `ws://127.0.0.1:${String(address.port)}` };
}

/** Opens a socket as the member, or answers the HTTP status the upgrade was refused with. */
async function openSocket(
  url: string,
  headers: Readonly<Record<string, string>>,
  options: { readonly autoPong?: boolean } = {},
): Promise<TestSocket | number> {
  const socket = new WebSocket(url, { headers, autoPong: options.autoPong ?? true });
  return new Promise((resolve, reject) => {
    socket.once("open", () => {
      const opened = new TestSocket(socket);
      sockets.push(opened);
      resolve(opened);
    });
    socket.once("unexpected-response", (_request, response) => {
      resolve(response.statusCode ?? 0);
    });
    socket.once("error", reject);
  });
}

async function connect(
  { url }: Listening,
  member: SignedInTestMember,
  options: { readonly autoPong?: boolean } = {},
): Promise<TestSocket> {
  const socket = await openSocket(
    `${url}${EVENTS_PATH}`,
    { cookie: member.cookie, origin: ORIGIN },
    options,
  );
  if (typeof socket === "number") throw new Error(`The upgrade was refused with ${String(socket)}`);
  return socket;
}

// RFC 7636 Appendix B.
const CODE_VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CODE_CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

/** Signs the member's native app in through a one-time code, and answers its bearer token. */
async function appToken({ family }: Listening, member: SignedInTestMember): Promise<string> {
  const issued = await family.app.inject({
    method: "POST",
    url: "/api/v1/app-sign-in/codes",
    headers: { ...apiHeaders, cookie: member.cookie },
    payload: {
      redirectUri: TEST_APP_REDIRECT_URI,
      codeChallenge: CODE_CHALLENGE,
      codeChallengeMethod: "S256",
      state: "state",
    },
  });
  const { redirectTo } = issued.json<{ redirectTo: string }>();
  const swapped = await family.app.inject({
    method: "POST",
    url: "/api/v1/app-sign-in/token",
    payload: {
      code: new URL(redirectTo).searchParams.get("code"),
      codeVerifier: CODE_VERIFIER,
      redirectUri: TEST_APP_REDIRECT_URI,
    },
  });
  expect(swapped.statusCode, swapped.body).toBe(200);
  return swapped.json<{ token: string }>().token;
}

/** Opens a socket as the member's native app does: a bearer header and no Origin. */
async function connectApp({ url }: Listening, token: string): Promise<TestSocket> {
  const socket = await openSocket(`${url}${EVENTS_PATH}`, { authorization: `Bearer ${token}` });
  if (typeof socket === "number") throw new Error(`The upgrade was refused with ${String(socket)}`);
  return socket;
}

/** Sends an upgrade request with `target` as written, which a WebSocket client would refuse to. */
async function rawUpgrade({ url }: Listening, target: string): Promise<string> {
  const { port } = new URL(url);
  const socket = connectTcp(Number(port), "127.0.0.1");
  socket.setEncoding("utf8");
  socket.end(
    [
      `GET ${target} HTTP/1.1`,
      `Host: 127.0.0.1:${port}`,
      "Connection: Upgrade",
      "Upgrade: websocket",
      "Sec-WebSocket-Version: 13",
      `Sec-WebSocket-Key: ${Buffer.from(randomUUID()).toString("base64")}`,
      `Origin: ${ORIGIN}`,
      "",
      "",
    ].join("\r\n"),
  );
  let response = "";
  for await (const chunk of socket) response += String(chunk);
  return response;
}

function publishNote(
  { fixture }: Listening,
  audience: { kind: "module" } | { kind: "members"; memberIds: string[] } = { kind: "module" },
): string {
  const noteId = randomUUID();
  fixture.liveEvents().publish({ type: noteAddedEvent.type, noteId }, { audience });
  return noteId;
}

function noteIds(events: readonly LiveEvent[]): readonly unknown[] {
  return events
    .filter((event) => event.type === noteAddedEvent.type)
    .map((event) => event["noteId"]);
}

async function switchFixture(
  family: Family,
  admin: SignedInTestMember,
  on: boolean,
): Promise<void> {
  const response = await family.app.inject({
    method: "PUT",
    url: `/api/v1/modules/${FIXTURE_MODULE_KEY}/switch`,
    headers: { ...apiHeaders, cookie: admin.cookie },
    payload: { on },
  });
  expect(response.statusCode, response.body).toBe(200);
}

describe("opening the socket", () => {
  it("opens with the session cookie from the instance's own pages", async () => {
    const server = await listening();
    const parent = await server.family.makeSignedInMember({ role: "parent" });

    const socket = await connect(server, parent);
    const { subscribed } = await socket.subscribe();

    expect(subscribed).toEqual({
      type: "subscribed",
      streamId: server.family.app.eventStream.streamId,
      // Making the member already published members-changed, so the stream isn't at 0.
      sequence: expect.any(Number),
      events: [...SUBSCRIBED_TYPES].toSorted(),
      catchUp: "none",
    });
    expect(server.family.app.eventStream.openConnections()).toBe(1);
  });

  it("marks the handshake of a deprecated version with Deprecation and Sunset", async () => {
    const server = await listening(undefined, {
      apiVersions: [
        { version: "v1", state: "deprecated", deprecation: "2027-03-01", sunset: "2028-03-01" },
      ],
    });
    const parent = await server.family.makeSignedInMember({ role: "parent" });
    const socket = new WebSocket(`${server.url}${EVENTS_PATH}`, {
      headers: { cookie: parent.cookie, origin: ORIGIN },
    });
    const handshake = new Promise<IncomingMessage>((resolve) => socket.once("upgrade", resolve));
    await new Promise((resolve, reject) => {
      socket.once("open", resolve);
      socket.once("error", reject);
    });
    sockets.push(new TestSocket(socket));

    const { headers } = await handshake;
    expect(headers["deprecation"]).toBe(`@${String(Date.UTC(2027, 2, 1) / 1000)}`);
    expect(headers["sunset"]).toBe("Wed, 01 Mar 2028 00:00:00 GMT");
  });

  it.each([
    ["no session", (_member: SignedInTestMember) => ({ origin: ORIGIN }), EVENTS_PATH, 401],
    [
      "an unknown session",
      () => ({ origin: ORIGIN, cookie: "__Host-nha_session=unknown" }),
      EVENTS_PATH,
      401,
    ],
    [
      "a token in the query string alone",
      () => ({ origin: ORIGIN }),
      `${EVENTS_PATH}?token=TOKEN&session=TOKEN&access_token=TOKEN`,
      401,
    ],
    [
      "another site's Origin",
      (member: SignedInTestMember) => ({ origin: "https://evil.example", cookie: member.cookie }),
      EVENTS_PATH,
      403,
    ],
    ["no Origin", (member: SignedInTestMember) => ({ cookie: member.cookie }), EVENTS_PATH, 403],
    [
      "another path",
      (member: SignedInTestMember) => ({ origin: ORIGIN, cookie: member.cookie }),
      "/api/v1/other",
      404,
    ],
  ] as const)("refuses %s", async (_case, headersOf, path, status) => {
    const server = await listening();
    const parent = await server.family.makeSignedInMember({ role: "parent" });

    const refused = await openSocket(
      `${server.url}${path.replaceAll("TOKEN", parent.token)}`,
      headersOf(parent),
    );

    expect(refused).toBe(status);
  });

  it("opens with a native app's bearer token and no Origin", async () => {
    const server = await listening();
    const parent = await server.family.makeSignedInMember({ role: "parent" });

    const socket = await connectApp(server, await appToken(server, parent));

    expect((await socket.subscribe()).subscribed.catchUp).toBe("none");
    expect(server.family.app.eventStream.openConnections()).toBe(1);
  });

  it("checks the Origin of a bearer request no more than the API does", async () => {
    const server = await listening();
    const parent = await server.family.makeSignedInMember({ role: "parent" });
    const token = await appToken(server, parent);

    const opened = await openSocket(`${server.url}${EVENTS_PATH}`, {
      authorization: `Bearer ${token}`,
      origin: "https://evil.example",
    });

    // A page can't send an Authorization header across sites, so the token alone admits it.
    expect(opened).not.toBeTypeOf("number");
  });

  it.each([
    ["an empty bearer", () => "Bearer "],
    ["an unknown bearer", () => "Bearer unknown-token"],
    [
      "a browser session's token as a bearer",
      (member: SignedInTestMember) => `Bearer ${member.token}`,
    ],
  ] as const)("refuses %s with 401", async (_case, authorizationOf) => {
    const server = await listening();
    const parent = await server.family.makeSignedInMember({ role: "parent" });

    const refused = await openSocket(`${server.url}${EVENTS_PATH}`, {
      authorization: authorizationOf(parent),
    });

    expect(refused).toBe(401);
  });

  it("checks the Origin of a request with another scheme, as a browser may send a proxy's credentials by itself", async () => {
    const server = await listening();
    const parent = await server.family.makeSignedInMember({ role: "parent" });
    const basic = `Basic ${Buffer.from("proxy:secret").toString("base64")}`;

    const refused = await openSocket(`${server.url}${EVENTS_PATH}`, {
      authorization: basic,
      origin: "https://evil.example",
      cookie: parent.cookie,
    });
    const opened = await openSocket(`${server.url}${EVENTS_PATH}`, {
      authorization: basic,
      origin: ORIGIN,
      cookie: parent.cookie,
    });

    expect(refused).toBe(403);
    expect(opened).not.toBeTypeOf("number");
  });

  it("refuses an app session's token as the session cookie", async () => {
    const server = await listening();
    const parent = await server.family.makeSignedInMember({ role: "parent" });
    const token = await appToken(server, parent);

    const refused = await openSocket(`${server.url}${EVENTS_PATH}`, {
      origin: ORIGIN,
      cookie: sessionCookieHeader(token),
    });

    expect(refused).toBe(401);
  });

  it("refuses an upgrade to an address it can't read, and goes on serving", async () => {
    const server = await listening();
    const parent = await server.family.makeSignedInMember({ role: "parent" });

    const response = await rawUpgrade(server, "http://[");

    expect(response).toMatch(/^HTTP\/1\.1 400 /);
    expect((await (await connect(server, parent)).subscribe()).subscribed.catchUp).toBe("none");
  });

  it("answers a malformed message with refused and stays open", async () => {
    const server = await listening();
    const socket = await connect(
      server,
      await server.family.makeSignedInMember({ role: "parent" }),
    );

    socket.send("not json");
    socket.send(JSON.stringify({ type: "subscribe", events: ["Not A Type"] }));
    socket.send(JSON.stringify({ type: "unsubscribe", events: [] }));

    expect(await socket.received(3)).toEqual([
      { type: "refused", reason: expect.any(String) },
      { type: "refused", reason: expect.any(String) },
      { type: "refused", reason: expect.any(String) },
    ]);
    expect((await socket.subscribe()).subscribed.catchUp).toBe("none");
  });
});

describe("sending events", () => {
  it("sends only the subscribed types, each with the next server-wide sequence", async () => {
    const server = await listening();
    const parent = await server.family.makeSignedInMember({ role: "parent" });
    const notesOnly = await connect(server, parent);
    const typingOnly = await connect(server, parent);
    const { subscribed } = await notesOnly.subscribe([noteAddedEvent.type]);
    await typingOnly.subscribe([noteTypingEvent.type]);

    const first = publishNote(server);
    server.fixture
      .liveEvents()
      .publish(
        { type: noteTypingEvent.type, memberId: parent.member.id },
        { audience: { kind: "module" }, ephemeral: true },
      );
    const second = publishNote(server);

    expect(liveEvents(await notesOnly.received(2))).toEqual([
      {
        type: noteAddedEvent.type,
        noteId: first,
        occurredAt: expect.any(String),
        sequence: subscribed.sequence + 1,
      },
      {
        type: noteAddedEvent.type,
        noteId: second,
        occurredAt: expect.any(String),
        sequence: subscribed.sequence + 2,
      },
    ]);
    expect(liveEvents(await typingOnly.received(1))).toEqual([
      { type: noteTypingEvent.type, memberId: parent.member.id, occurredAt: expect.any(String) },
    ]);
  });

  it("publishes through the module's port when a route changes something", async () => {
    const server = await listening();
    const parent = await server.family.makeSignedInMember({ role: "parent" });
    const socket = await connect(server, parent);
    const { subscribed } = await socket.subscribe();

    const added = await server.family.app.inject({
      method: "POST",
      url: fixtureRoutes.addNote.path,
      headers: { ...apiHeaders, cookie: parent.cookie },
      payload: { text: "Milk" },
    });

    expect(added.statusCode).toBe(201);
    const [event] = liveEvents(await socket.received(1));
    expect(event).toEqual({
      type: noteAddedEvent.type,
      noteId: expect.any(String),
      occurredAt: expect.any(String),
      sequence: subscribed.sequence + 1,
    });
    expect(JSON.stringify(event)).not.toContain("Milk");
  });

  it("refuses to publish a type no module declares, or fields its schema lacks", async () => {
    const server = await listening();
    // The stream as the untyped port a JavaScript module could call.
    const port = server.family.app.eventStream;
    const audience = { audience: { kind: "module" } } as const;

    expect(() => {
      port.publish({ type: "fixture-notes.unknown" }, audience);
    }).toThrow(/No module declares/);
    expect(() => {
      port.publish({ type: "module-switched", moduleKey: "x", on: true }, audience);
    }).toThrow(/No module declares/);
    expect(() => {
      port.publish({ type: noteAddedEvent.type, noteId: randomUUID(), text: "Milk" }, audience);
    }).toThrow(ZodError);
  });

  it("sends a members audience only to those members", async () => {
    const server = await listening();
    const parent = await server.family.makeSignedInMember({ role: "parent" });
    const child = await server.family.makeSignedInMember({ role: "child" });
    const parentSocket = await connect(server, parent);
    const childSocket = await connect(server, child);
    await parentSocket.subscribe();
    await childSocket.subscribe();

    const forParent = publishNote(server, { kind: "members", memberIds: [parent.member.id] });
    const forAll = publishNote(server);

    expect(noteIds(await parentSocket.drain())).toEqual([forParent, forAll]);
    expect(noteIds(await childSocket.drain())).toEqual([forAll]);
  });

  it("stops a module's events while it is off, and tells every member of the switch", async () => {
    const server = await listening({ parent: "edit", child: "none" });
    const admin = await server.family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await server.family.makeSignedInMember({ role: "child" });
    const adminSocket = await connect(server, admin);
    const childSocket = await connect(server, child);
    const { subscribed } = await adminSocket.subscribe();
    await childSocket.subscribe();

    await switchFixture(server.family, admin, false);
    publishNote(server);

    const switched = {
      type: "module-switched",
      moduleKey: FIXTURE_MODULE_KEY,
      on: false,
      occurredAt: expect.any(String),
      sequence: subscribed.sequence + 1,
    };
    expect(await adminSocket.drain()).toEqual([switched]);
    // Even a member with none hears of the switch: it is a platform event.
    expect(await childSocket.drain()).toEqual([switched]);

    await switchFixture(server.family, admin, true);
    const afterOn = publishNote(server);
    expect(noteIds(await adminSocket.drain())).toEqual([afterOn]);
  });

  it("stops events for a member with none, while permissions-changed still reaches them", async () => {
    const server = await listening({ parent: "edit", child: "none" });
    const child = await server.family.makeSignedInMember({ role: "child" });
    const childSocket = await connect(server, child);
    const { subscribed } = await childSocket.subscribe();

    publishNote(server);
    publishNote(server, { kind: "members", memberIds: [child.member.id] });
    server.family.app.eventStream.publishPlatform(
      { type: "permissions-changed", moduleKey: FIXTURE_MODULE_KEY },
      { kind: "members", memberIds: [child.member.id] },
    );

    expect(await childSocket.drain()).toEqual([
      {
        type: "permissions-changed",
        moduleKey: FIXTURE_MODULE_KEY,
        occurredAt: expect.any(String),
        sequence: subscribed.sequence + 3,
      },
    ]);
  });

  it("tells only the member of a change of their permission, then stops the module's events for none", async () => {
    const server = await listening();
    const parent = await server.family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await server.family.makeSignedInMember({ role: "child" });
    const otherChild = await server.family.makeSignedInMember({ role: "child" });
    const parentSocket = await connect(server, parent);
    const childSocket = await connect(server, child);
    const otherSocket = await connect(server, otherChild);
    await parentSocket.subscribe();
    const { subscribed } = await childSocket.subscribe();
    await otherSocket.subscribe();

    await setPermissions(server.family, parent, child, { [FIXTURE_MODULE_KEY]: "none" });
    const afterNone = publishNote(server);

    expect(await childSocket.drain()).toEqual([
      {
        type: "permissions-changed",
        moduleKey: FIXTURE_MODULE_KEY,
        occurredAt: expect.any(String),
        sequence: subscribed.sequence + 1,
      },
    ]);
    // Nobody else hears of it, and they keep the module's events.
    for (const socket of [otherSocket, parentSocket]) {
      const events = await socket.drain();
      expect(events.map((event) => event.type)).toEqual([noteAddedEvent.type]);
      expect(noteIds(events)).toEqual([afterNone]);
    }
  });
});

async function setPermissions(
  family: Family,
  actor: SignedInTestMember,
  target: SignedInTestMember,
  permissions: Readonly<Record<string, string>>,
): Promise<void> {
  const response = await family.app.inject({
    method: "PUT",
    url: `/api/v1/members/${target.member.id}/permissions`,
    headers: { ...apiHeaders, cookie: actor.cookie },
    payload: { permissions },
  });
  expect(response.statusCode, response.body).toBe(200);
}

/** Subscribes, disconnects, runs `duringGap`, then reconnects resuming where it stopped. */
async function resumeAfterGap(
  server: Listening,
  member: SignedInTestMember,
  duringGap: () => Promise<void> | void,
  events: readonly string[] = SUBSCRIBED_TYPES,
) {
  const before = await connect(server, member);
  const { subscribed } = await before.subscribe(events);
  before.close();
  await before.closed;
  await duringGap();
  const after = await connect(server, member);
  const resumed = await after.subscribe(events, {
    streamId: subscribed.streamId,
    sequence: subscribed.sequence,
  });
  return { ...resumed, resumedFrom: subscribed.sequence };
}

describe("resuming", () => {
  it("replays exactly the missed events of the subscribed types", async () => {
    const server = await listening();
    const parent = await server.family.makeSignedInMember({ role: "parent" });
    publishNote(server);
    const missed: string[] = [];

    const { subscribed, events, resumedFrom } = await resumeAfterGap(
      server,
      parent,
      () => {
        missed.push(publishNote(server));
        server.fixture
          .liveEvents()
          .publish(
            { type: noteTypingEvent.type, memberId: parent.member.id },
            { audience: { kind: "module" }, ephemeral: true },
          );
        missed.push(publishNote(server));
      },
      [noteAddedEvent.type, noteTypingEvent.type],
    );

    expect(subscribed.catchUp).toBe("replayed");
    expect(subscribed.sequence).toBe(resumedFrom + 2);
    // The ephemeral event was never kept, so it isn't replayed.
    expect(events.map((event) => [event.type, event["noteId"], event.sequence])).toEqual([
      [noteAddedEvent.type, missed[0], resumedFrom + 1],
      [noteAddedEvent.type, missed[1], resumedFrom + 2],
    ]);
  });

  it("filters the replay by the audience", async () => {
    const server = await listening();
    const parent = await server.family.makeSignedInMember({ role: "parent" });
    const child = await server.family.makeSignedInMember({ role: "child" });
    let forAll = "";

    const { events } = await resumeAfterGap(server, child, () => {
      publishNote(server, { kind: "members", memberIds: [parent.member.id] });
      forAll = publishNote(server);
    });

    expect(noteIds(events)).toEqual([forAll]);
  });

  it("filters the replay by the module's state now, keeping the switch", async () => {
    const server = await listening();
    const admin = await server.family.makeSignedInMember({ role: "parent", isAdmin: true });

    const { subscribed, events } = await resumeAfterGap(server, admin, async () => {
      publishNote(server);
      await switchFixture(server.family, admin, false);
    });

    expect(subscribed.catchUp).toBe("replayed");
    expect(events.map((event) => event.type)).toEqual(["module-switched"]);
  });

  it("filters the replay by the member's permission now", async () => {
    const server = await listening({ parent: "edit", child: "none" });
    const child = await server.family.makeSignedInMember({ role: "child" });

    const { subscribed, events } = await resumeAfterGap(server, child, () => {
      publishNote(server);
      publishNote(server, { kind: "members", memberIds: [child.member.id] });
    });

    expect(subscribed.catchUp).toBe("replayed");
    expect(events).toEqual([]);
  });

  it("leaves out a module's events once the member's own permission on it is none, keeping the change", async () => {
    const server = await listening();
    const parent = await server.family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await server.family.makeSignedInMember({ role: "child" });

    const { subscribed, events } = await resumeAfterGap(server, child, async () => {
      publishNote(server);
      publishNote(server, { kind: "members", memberIds: [child.member.id] });
      await setPermissions(server.family, parent, child, { [FIXTURE_MODULE_KEY]: "none" });
    });

    expect(subscribed.catchUp).toBe("replayed");
    expect(events.map((event) => [event.type, event["moduleKey"]])).toEqual([
      ["permissions-changed", FIXTURE_MODULE_KEY],
    ]);

    // Another Child, whose permission is still the default, gets the module's event replayed.
    const otherChild = await server.family.makeSignedInMember({ role: "child" });
    const other = await connect(server, otherChild);
    const replay = await other.subscribe(SUBSCRIBED_TYPES, {
      streamId: subscribed.streamId,
      sequence: 0,
    });
    expect(replay.events.map((event) => event.type)).toEqual([noteAddedEvent.type]);
  });

  it("answers refetch-all to another stream, as after a restart", async () => {
    const server = await listening();
    const parent = await server.family.makeSignedInMember({ role: "parent" });
    publishNote(server);
    const socket = await connect(server, parent);

    const { subscribed, events } = await socket.subscribe(SUBSCRIBED_TYPES, {
      streamId: randomUUID(),
      sequence: 1,
    });

    expect(subscribed.catchUp).toBe("refetch-all");
    expect(events).toEqual([]);
  });

  it("makes a new stream at every start", async () => {
    const first = await listening();
    const second = await listening();

    expect(first.family.app.eventStream.streamId).not.toBe(second.family.app.eventStream.streamId);
  });

  it("answers refetch-all to a sequence no longer in the buffer", async () => {
    const server = await listening();
    const parent = await server.family.makeSignedInMember({ role: "parent" });

    const { subscribed, events } = await resumeAfterGap(server, parent, () => {
      publishNote(server);
      server.family.clock.advance({ minutes: 31 });
      publishNote(server);
    });

    expect(subscribed.catchUp).toBe("refetch-all");
    expect(events).toEqual([]);
  });
});

describe("closing sockets", () => {
  it("closes the session's sockets with 4401 on sign-out, and only them", async () => {
    const server = await listening();
    const parent = await server.family.makeSignedInMember({ role: "parent" });
    const other = await server.family.makeSignedInMember({ role: "parent" });
    const signingOut = await connect(server, parent);
    const staying = await connect(server, other);

    const response = await server.family.app.inject({
      method: "DELETE",
      url: "/api/v1/session",
      headers: { ...apiHeaders, cookie: parent.cookie },
    });

    expect(response.statusCode).toBeLessThan(300);
    expect(await signingOut.closed).toBe(SESSION_ENDED_CLOSE_CODE);
    expect((await staying.subscribe()).subscribed.catchUp).toBe("none");
  });

  it("closes an app session's socket with 4401 when the app signs out, and only it", async () => {
    const server = await listening();
    const parent = await server.family.makeSignedInMember({ role: "parent" });
    const token = await appToken(server, parent);
    const app = await connectApp(server, token);
    const browser = await connect(server, parent);

    const response = await server.family.app.inject({
      method: "DELETE",
      url: "/api/v1/session",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode, response.body).toBeLessThan(300);
    expect(await app.closed).toBe(SESSION_ENDED_CLOSE_CODE);
    expect((await browser.subscribe()).subscribed.catchUp).toBe("none");
  });

  it("closes an app session's socket with 4401 when it is ended from the device list", async () => {
    const server = await listening();
    const parent = await server.family.makeSignedInMember({ role: "parent" });
    const app = await connectApp(server, await appToken(server, parent));
    const listed = await server.family.app.inject({
      method: "GET",
      url: "/api/v1/account/sessions",
      headers: { ...apiHeaders, cookie: parent.cookie },
    });
    const appSession = listed
      .json<{ sessions: { id: string; client: string }[] }>()
      .sessions.find((session) => session.client === "app");

    const response = await server.family.app.inject({
      method: "DELETE",
      url: `/api/v1/account/sessions/${appSession?.id ?? ""}`,
      headers: { ...apiHeaders, cookie: parent.cookie },
    });

    expect(response.statusCode, response.body).toBeLessThan(300);
    expect(await app.closed).toBe(SESSION_ENDED_CLOSE_CODE);
  });

  it("closes a socket whose session expired with 4401 at the next check", async () => {
    const server = await listening(undefined, { liveUpdatesTiming: { sessionCheckEveryMs: 20 } });
    const parent = await server.family.makeSignedInMember({ role: "parent" });
    const socket = await connect(server, parent);

    server.family.clock.advance({ days: 31 });

    expect(await socket.closed).toBe(SESSION_ENDED_CLOSE_CODE);
  });

  it("terminates a socket that doesn't answer a ping", async () => {
    const server = await listening(undefined, { liveUpdatesTiming: { heartbeatEveryMs: 20 } });
    const parent = await server.family.makeSignedInMember({ role: "parent" });
    const answering = await connect(server, parent);
    const silent = await connect(server, parent, { autoPong: false });

    // Terminated, with no close frame: 1006.
    expect(await silent.closed).toBe(1006);
    // The server forgets the socket once its own end closes, which may come after the client's.
    await expect.poll(() => server.family.app.eventStream.openConnections()).toBe(1);
    expect((await answering.subscribe()).subscribed.catchUp).toBe("none");
  });

  it("closes every socket when the server stops", async () => {
    const server = await listening();
    const socket = await connect(
      server,
      await server.family.makeSignedInMember({ role: "parent" }),
    );

    families.splice(families.indexOf(server.family), 1);
    await server.family.close();

    expect(await socket.closed).toBe(1001);
  });
});
