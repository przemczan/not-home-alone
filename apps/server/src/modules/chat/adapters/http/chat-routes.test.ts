import { randomUUID } from "node:crypto";
import {
  CHAT_MODULE_KEY,
  conversationChangedEvent,
  conversationHiddenEvent,
  conversationShownEvent,
  EVENTS_PATH,
  messageDeletedEvent,
  messageEditedEvent,
  messagePostedEvent,
  MESSAGES_PAGE_SIZE,
  problemMediaType,
  problemTypes,
  serverMessageSchema,
  type ChatConversation,
  type ChatMessage,
  type ProblemType,
  type ServerMessage,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../../modules.ts";
import type {
  LiveEventFields,
  PublishOptions,
} from "../../../../platform/live-updates/live-events.ts";
import type { ModuleFactory } from "../../../../platform/modules/index.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";
import { chatModule } from "../../index.ts";

interface Published {
  readonly event: LiveEventFields;
  readonly options: PublishOptions;
}

interface ChatFamily extends Family {
  /** Every event the module published, in order, as it gave them to the platform's port. */
  readonly published: Published[];
  /** The events published while a transaction was still open: none, if they wait for the commit. */
  readonly publishedInTransaction: Published[];
}

interface MessagesPage {
  readonly messages: ChatMessage[];
  readonly nextCursor: string | null;
}

const families: Family[] = [];
const sockets: WebSocket[] = [];

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.close();
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

/**
 * A family whose chat records what it publishes: the module is built with the platform's port
 * wrapped in a spy that keeps each event, notes whether a transaction was open, and passes it on.
 */
async function chatFamily(): Promise<ChatFamily> {
  const published: Published[] = [];
  const publishedInTransaction: Published[] = [];
  const recording: ModuleFactory = (platform) =>
    chatModule({
      ...platform,
      liveEvents: {
        publish(event, options) {
          published.push({ event, options });
          if (platform.database.sqlite.inTransaction) {
            publishedInTransaction.push({ event, options });
          }
          platform.liveEvents.publish(event, options);
        },
      },
    });
  const family = await makeFamily({
    modules: instanceModules.map((module) => (module === chatModule ? recording : module)),
  });
  families.push(family);
  return { ...family, published, publishedInTransaction };
}

function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

interface Call {
  readonly method: "GET" | "POST" | "PATCH" | "DELETE" | "PUT";
  readonly url: string;
  readonly payload?: object;
}

const BASE = "/api/v1/chat";

const calls = {
  listConversations: (): Call => ({ method: "GET", url: `${BASE}/conversations` }),
  getConversation: (id: string): Call => ({ method: "GET", url: `${BASE}/conversations/${id}` }),
  createRoom: (name: string): Call => ({ method: "POST", url: `${BASE}/rooms`, payload: { name } }),
  createPrivateRoom: (name: string, memberIds: readonly string[]): Call => ({
    method: "POST",
    url: `${BASE}/private-rooms`,
    payload: { name, memberIds },
  }),
  openDirectMessage: (memberId: string): Call => ({
    method: "POST",
    url: `${BASE}/direct-messages`,
    payload: { memberId },
  }),
  renameConversation: (id: string, name: string): Call => ({
    method: "PATCH",
    url: `${BASE}/conversations/${id}`,
    payload: { name },
  }),
  deleteConversation: (id: string): Call => ({
    method: "DELETE",
    url: `${BASE}/conversations/${id}`,
  }),
  addMembers: (id: string, memberIds: readonly string[]): Call => ({
    method: "POST",
    url: `${BASE}/conversations/${id}/members`,
    payload: { memberIds },
  }),
  leaveConversation: (id: string): Call => ({
    method: "DELETE",
    url: `${BASE}/conversations/${id}/membership`,
  }),
  listMessages: (id: string, cursor?: string): Call => ({
    method: "GET",
    url: `${BASE}/conversations/${id}/messages${cursor === undefined ? "" : `?cursor=${cursor}`}`,
  }),
  postMessage: (id: string, text: string): Call => ({
    method: "POST",
    url: `${BASE}/conversations/${id}/messages`,
    payload: { text },
  }),
  editMessage: (id: string, text: string): Call => ({
    method: "PATCH",
    url: `${BASE}/messages/${id}`,
    payload: { text },
  }),
  deleteMessage: (id: string): Call => ({ method: "DELETE", url: `${BASE}/messages/${id}` }),
};

/** Every route that names a conversation, on the given one, and the message routes on a message. */
function namedRoutes(
  conversationId: string,
  messageId: string,
  memberId: string,
): { readonly name: string; readonly call: Call }[] {
  return [
    { name: "getConversation", call: calls.getConversation(conversationId) },
    { name: "renameConversation", call: calls.renameConversation(conversationId, "Ours") },
    { name: "deleteConversation", call: calls.deleteConversation(conversationId) },
    { name: "addMembers", call: calls.addMembers(conversationId, [memberId]) },
    { name: "leaveConversation", call: calls.leaveConversation(conversationId) },
    { name: "listMessages", call: calls.listMessages(conversationId) },
    { name: "postMessage", call: calls.postMessage(conversationId, "Hello") },
    { name: "editMessage", call: calls.editMessage(messageId, "Changed") },
    { name: "deleteMessage", call: calls.deleteMessage(messageId) },
  ];
}

/** Every route, the reads marked: they need view, the rest edit. */
function everyRoute(
  conversationId: string,
  messageId: string,
  memberId: string,
): { readonly name: string; readonly call: Call; readonly writes: boolean }[] {
  const reads = new Set(["getConversation", "listMessages"]);
  return [
    { name: "listConversations", call: calls.listConversations(), writes: false },
    { name: "createRoom", call: calls.createRoom("New"), writes: true },
    { name: "createPrivateRoom", call: calls.createPrivateRoom("New", [memberId]), writes: true },
    { name: "openDirectMessage", call: calls.openDirectMessage(memberId), writes: true },
    ...namedRoutes(conversationId, messageId, memberId).map((route) => ({
      ...route,
      writes: !reads.has(route.name),
    })),
  ];
}

async function call(
  family: Family,
  member: SignedInTestMember,
  request: Call,
): Promise<InjectResponse> {
  return family.app.inject({
    method: request.method,
    url: request.url,
    headers: { ...apiHeaders, cookie: member.cookie },
    ...(request.payload === undefined ? {} : { payload: request.payload }),
  });
}

async function answered<Body>(response: Promise<InjectResponse>, status = 200): Promise<Body> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(status);
  return answer.json<Body>();
}

async function expectStatus(response: Promise<InjectResponse>, status: number): Promise<void> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(status);
}

async function listed(family: Family, member: SignedInTestMember): Promise<ChatConversation[]> {
  return (
    await answered<{ conversations: ChatConversation[] }>(
      call(family, member, calls.listConversations()),
    )
  ).conversations;
}

async function general(family: Family, member: SignedInTestMember): Promise<ChatConversation> {
  const found = (await listed(family, member)).find((each) => each.kind === "general");
  if (found === undefined) throw new Error("No General listed");
  return found;
}

async function makeRoom(
  family: Family,
  member: SignedInTestMember,
  name = "Holidays",
): Promise<ChatConversation> {
  return answered<ChatConversation>(call(family, member, calls.createRoom(name)), 201);
}

async function makePrivateRoom(
  family: Family,
  member: SignedInTestMember,
  others: readonly SignedInTestMember[],
  name = "Secret",
): Promise<ChatConversation> {
  return answered<ChatConversation>(
    call(
      family,
      member,
      calls.createPrivateRoom(
        name,
        others.map((other) => other.member.id),
      ),
    ),
    201,
  );
}

async function openDirect(
  family: Family,
  member: SignedInTestMember,
  other: SignedInTestMember,
  status = 201,
): Promise<ChatConversation> {
  return answered<ChatConversation>(
    call(family, member, calls.openDirectMessage(other.member.id)),
    status,
  );
}

async function post(
  family: Family,
  member: SignedInTestMember,
  conversationId: string,
  text = "Hello",
): Promise<ChatMessage> {
  return answered<ChatMessage>(call(family, member, calls.postMessage(conversationId, text)), 201);
}

async function messagesOf(
  family: Family,
  member: SignedInTestMember,
  conversationId: string,
): Promise<ChatMessage[]> {
  return (await answered<MessagesPage>(call(family, member, calls.listMessages(conversationId))))
    .messages;
}

async function removeMember(
  family: Family,
  admin: SignedInTestMember,
  member: SignedInTestMember,
): Promise<void> {
  await expectStatus(
    call(family, admin, { method: "DELETE", url: `/api/v1/members/${member.member.id}` }),
    204,
  );
}

async function setPermission(
  family: Family,
  parent: SignedInTestMember,
  member: SignedInTestMember,
  permission: "none" | "view" | "edit",
): Promise<void> {
  await expectStatus(
    call(family, parent, {
      method: "PUT",
      url: `/api/v1/members/${member.member.id}/permissions`,
      payload: { permissions: { [CHAT_MODULE_KEY]: permission } },
    }),
    200,
  );
}

const ALL = { post: true, rename: true, delete: true, addMembers: true, leave: true };
const POST_ONLY = { post: true, rename: false, delete: false, addMembers: false, leave: false };

function toMembers(...members: readonly SignedInTestMember[]): PublishOptions {
  return { audience: { kind: "members", memberIds: members.map((each) => each.member.id) } };
}

const toModule: PublishOptions = { audience: { kind: "module" } };

function conversationEvent(type: string, conversationId: string) {
  return { type, conversationId };
}

function messageEvent(type: string, conversationId: string, messageId: string) {
  return { type, conversationId, messageId };
}

describe("the chat routes", () => {
  it("lists General first, made once on first use, then the rooms by their latest message", async () => {
    const family = await chatFamily();
    const child = await family.makeSignedInMember({ role: "child" });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const madeAt = family.clock.now().toISOString();

    const [first] = await listed(family, child);
    expect(first).toEqual({
      id: expect.any(String),
      kind: "general",
      name: null,
      createdBy: null,
      createdAt: madeAt,
      lastMessageAt: null,
      memberIds: [],
      closed: false,
      can: POST_ONLY,
    });
    expect(await listed(family, parent)).toEqual([first]);

    const older = await makeRoom(family, child, "Older");
    family.clock.advance({ ms: 1000 });
    const newer = await makeRoom(family, parent, "Newer");
    family.clock.advance({ ms: 1000 });
    await post(family, child, older.id);

    expect((await listed(family, child)).map((each) => each.name)).toEqual([
      null,
      "Older",
      "Newer",
    ]);
    expect(newer).toMatchObject({
      kind: "family-room",
      name: "Newer",
      createdBy: parent.member.id,
      memberIds: [],
      // A Child renames any family room but deletes only their own.
      can: { post: true, rename: true, delete: true, addMembers: false, leave: false },
    });
    expect(await answered(call(family, child, calls.getConversation(newer.id)))).toEqual({
      ...newer,
      can: { post: true, rename: true, delete: false, addMembers: false, leave: false },
    });
  });

  it("makes, renames and deletes a family room, with its messages posted, edited and deleted", async () => {
    const family = await chatFamily();
    const child = await family.makeSignedInMember({ role: "child" });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const room = await makeRoom(family, child, "  Holidays ");
    expect(room.name).toBe("Holidays");

    const renamed = await answered<ChatConversation>(
      call(family, parent, calls.renameConversation(room.id, "Summer")),
    );
    expect(renamed.name).toBe("Summer");

    const postedAt = family.clock.now().toISOString();
    const message = await post(family, child, room.id, "  Beach? ");
    expect(message).toEqual({
      id: expect.any(String),
      conversationId: room.id,
      authorId: child.member.id,
      text: "Beach?",
      createdAt: postedAt,
      editedAt: null,
      deletedAt: null,
      can: { edit: true, delete: true },
    });
    family.clock.advance({ ms: 1000 });
    const edited = await answered<ChatMessage>(
      call(family, child, calls.editMessage(message.id, "Mountains?")),
    );
    expect(edited).toEqual({
      ...message,
      text: "Mountains?",
      editedAt: family.clock.now().toISOString(),
    });
    // Another member sees it, and a Parent may delete it in a family room but not edit it.
    expect(await messagesOf(family, parent, room.id)).toEqual([
      { ...edited, can: { edit: false, delete: true } },
    ]);

    await expectStatus(call(family, parent, calls.deleteMessage(message.id)), 204);
    const [deleted] = await messagesOf(family, child, room.id);
    expect(deleted).toEqual({
      ...edited,
      text: "",
      deletedAt: family.clock.now().toISOString(),
      can: { edit: false, delete: false },
    });
    expect(
      (await answered<ChatConversation>(call(family, child, calls.getConversation(room.id))))
        .lastMessageAt,
    ).toBe(postedAt);

    await expectStatus(call(family, child, calls.deleteConversation(room.id)), 204);
    expectProblem(
      await call(family, child, calls.getConversation(room.id)),
      404,
      problemTypes.notFound,
    );
    expect(
      family.database.sqlite
        .prepare("SELECT count(*) AS n FROM chat_messages WHERE conversation_id = ?")
        .get(room.id),
    ).toEqual({ n: 0 });
  });

  it("makes a private room with its maker in it, adds members once, and deletes it when the last one leaves", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const cat = await family.makeSignedInMember({ role: "parent" });

    const room = await makePrivateRoom(family, ann, [ben, ben, ann]);
    expect(room).toMatchObject({
      kind: "private-room",
      name: "Secret",
      createdBy: ann.member.id,
      memberIds: [ann.member.id, ben.member.id],
      can: ALL,
    });
    expect(await answered(call(family, ben, calls.getConversation(room.id)))).toEqual({
      ...room,
      can: { post: true, rename: false, delete: false, addMembers: true, leave: true },
    });
    expect((await listed(family, cat)).map((each) => each.id)).not.toContain(room.id);

    const grown = await answered<ChatConversation>(
      call(family, ben, calls.addMembers(room.id, [cat.member.id, ann.member.id])),
    );
    expect(grown.memberIds).toEqual([ann.member.id, ben.member.id, cat.member.id]);
    const again = await answered<ChatConversation>(
      call(family, ben, calls.addMembers(room.id, [cat.member.id])),
    );
    expect(again).toEqual(grown);

    await post(family, cat, room.id);
    for (const member of [ann, cat]) {
      await expectStatus(call(family, member, calls.leaveConversation(room.id)), 204);
    }
    expectProblem(
      await call(family, ann, calls.getConversation(room.id)),
      404,
      problemTypes.notFound,
    );
    expect(
      (await answered<ChatConversation>(call(family, ben, calls.getConversation(room.id))))
        .memberIds,
    ).toEqual([ben.member.id]);

    await expectStatus(call(family, ben, calls.leaveConversation(room.id)), 204);
    for (const table of ["chat_conversations", "chat_messages"]) {
      const column = table === "chat_conversations" ? "id" : "conversation_id";
      expect(
        family.database.sqlite
          .prepare(`SELECT count(*) AS n FROM ${table} WHERE ${column} = ?`)
          .get(room.id),
        table,
      ).toEqual({ n: 0 });
    }
  });

  it("opens one direct message a pair: made with 201, found with 200 by either member", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "parent" });

    const made = await openDirect(family, ann, ben, 201);
    expect(made).toMatchObject({
      kind: "direct",
      name: null,
      createdBy: ann.member.id,
      memberIds: [ann.member.id, ben.member.id],
      closed: false,
      can: POST_ONLY,
    });
    expect(await openDirect(family, ben, ann, 200)).toEqual(made);
    expect(await openDirect(family, ann, ben, 200)).toEqual(made);

    const message = await post(family, ben, made.id);
    expect(await messagesOf(family, ann, made.id)).toEqual([
      { ...message, can: { edit: false, delete: false } },
    ]);
  });

  it("pages messages newest first, 50 a page, with a cursor to the older ones", async () => {
    const family = await chatFamily();
    const member = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, member);
    const texts = Array.from({ length: MESSAGES_PAGE_SIZE + 2 }, (_, index) => `#${String(index)}`);
    for (const [index, text] of texts.entries()) {
      // Two at each time, so the id breaks the tie.
      if (index % 2 === 0) family.clock.advance({ ms: 1 });
      await post(family, member, id, text);
    }

    const first = await answered<MessagesPage>(call(family, member, calls.listMessages(id)));
    expect(first.messages).toHaveLength(MESSAGES_PAGE_SIZE);
    expect(first.nextCursor).not.toBeNull();
    const second = await answered<MessagesPage>(
      call(family, member, calls.listMessages(id, first.nextCursor ?? "")),
    );
    expect(second.nextCursor).toBeNull();
    const all = [...first.messages, ...second.messages];
    expect(new Set(all.map((message) => message.text)).size).toBe(texts.length);
    expect(all.map((message) => message.createdAt)).toEqual(
      all
        .map((message) => message.createdAt)
        .toSorted()
        .toReversed(),
    );

    expectProblem(
      await call(family, member, calls.listMessages(id, "not-a-cursor")),
      422,
      problemTypes.validationFailed,
    );
  });
});

describe("who may do what", () => {
  it("refuses renaming, deleting, adding to and leaving General, for a Parent and an admin too", async () => {
    const family = await chatFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const { id } = await general(family, parent);
    for (const member of [admin, parent]) {
      for (const request of [
        calls.renameConversation(id, "Ours"),
        calls.deleteConversation(id),
        calls.addMembers(id, [parent.member.id]),
        calls.leaveConversation(id),
      ]) {
        expectProblem(await call(family, member, request), 403, problemTypes.forbidden);
      }
    }
  });

  it("lets a family room's maker, a Parent or an admin delete it, never another Child", async () => {
    const family = await chatFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const other = await family.makeSignedInMember({ role: "child" });

    const rooms = [
      await makeRoom(family, other),
      await makeRoom(family, other),
      await makeRoom(family, other),
    ];
    expectProblem(
      await call(family, child, calls.deleteConversation(rooms[0]?.id ?? "")),
      403,
      problemTypes.forbidden,
    );
    await expectStatus(call(family, other, calls.deleteConversation(rooms[0]?.id ?? "")), 204);
    await expectStatus(call(family, parent, calls.deleteConversation(rooms[1]?.id ?? "")), 204);
    await expectStatus(call(family, admin, calls.deleteConversation(rooms[2]?.id ?? "")), 204);
  });

  it("lets only a private room's maker rename or delete it, and only while a member", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "parent" });
    const room = await makePrivateRoom(family, ann, [ben]);

    expectProblem(
      await call(family, ben, calls.renameConversation(room.id, "Ours")),
      403,
      problemTypes.forbidden,
    );
    expectProblem(
      await call(family, ben, calls.deleteConversation(room.id)),
      403,
      problemTypes.forbidden,
    );
    await answered(call(family, ann, calls.renameConversation(room.id, "Ours")));

    await expectStatus(call(family, ann, calls.leaveConversation(room.id)), 204);
    expectProblem(
      await call(family, ann, calls.renameConversation(room.id, "Mine")),
      404,
      problemTypes.notFound,
    );
    expectProblem(
      await call(family, ann, calls.deleteConversation(room.id)),
      404,
      problemTypes.notFound,
    );
  });

  it("answers not-found on every route to a Parent, an admin or a Child outside a private room or direct message", async () => {
    const family = await chatFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const outsider = await family.makeSignedInMember({ role: "child" });
    const room = await makePrivateRoom(family, ann, [ben]);
    const direct = await openDirect(family, ann, ben);
    const inRoom = await post(family, ann, room.id);
    const inDirect = await post(family, ann, direct.id);
    family.published.splice(0);

    for (const member of [admin, parent, outsider]) {
      for (const [conversation, message] of [
        [room, inRoom],
        [direct, inDirect],
      ] as const) {
        for (const route of namedRoutes(conversation.id, message.id, member.member.id)) {
          expectProblem(await call(family, member, route.call), 404, problemTypes.notFound);
        }
      }
      expect((await listed(family, member)).map((each) => each.id)).toEqual([expect.any(String)]);
    }
    expect(family.published).toEqual([]);
    expect(await messagesOf(family, ann, room.id)).toHaveLength(1);
  });

  it("refuses renaming, deleting, adding to and leaving a direct message", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ben = await family.makeSignedInMember({ role: "child" });
    const direct = await openDirect(family, ann, ben);
    for (const request of [
      calls.renameConversation(direct.id, "Us"),
      calls.deleteConversation(direct.id),
      calls.addMembers(direct.id, [ben.member.id]),
      calls.leaveConversation(direct.id),
    ]) {
      expectProblem(await call(family, ann, request), 403, problemTypes.forbidden);
    }
  });

  it("refuses adding members to and leaving a family room", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "parent" });
    const room = await makeRoom(family, ann);
    expectProblem(
      await call(family, ann, calls.addMembers(room.id, [ann.member.id])),
      403,
      problemTypes.forbidden,
    );
    expectProblem(
      await call(family, ann, calls.leaveConversation(room.id)),
      403,
      problemTypes.forbidden,
    );
  });

  it("lets only a message's author edit it, and a Parent or admin delete others' only in General and family rooms", async () => {
    const family = await chatFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const other = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, child);
    const room = await makePrivateRoom(family, child, [parent, admin, other]);
    const direct = await openDirect(family, child, parent);

    const inGeneral = await post(family, child, id);
    for (const member of [admin, parent, other]) {
      expectProblem(
        await call(family, member, calls.editMessage(inGeneral.id, "Mine")),
        403,
        problemTypes.forbidden,
      );
    }
    expectProblem(
      await call(family, other, calls.deleteMessage(inGeneral.id)),
      403,
      problemTypes.forbidden,
    );
    await expectStatus(call(family, admin, calls.deleteMessage(inGeneral.id)), 204);

    const inRoom = await post(family, child, room.id);
    const inDirect = await post(family, child, direct.id);
    for (const [member, message] of [
      [parent, inRoom],
      [admin, inRoom],
      [other, inRoom],
      [parent, inDirect],
    ] as const) {
      expectProblem(
        await call(family, member, calls.deleteMessage(message.id)),
        403,
        problemTypes.forbidden,
      );
    }
    await expectStatus(call(family, child, calls.deleteMessage(inRoom.id)), 204);
  });

  it("answers not-found to editing a deleted message, and deleting it again changes nothing", async () => {
    const family = await chatFamily();
    const member = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, member);
    const message = await post(family, member, id);
    await expectStatus(call(family, member, calls.deleteMessage(message.id)), 204);
    const [deleted] = await messagesOf(family, member, id);
    family.published.splice(0);
    family.clock.advance({ ms: 1000 });

    expectProblem(
      await call(family, member, calls.editMessage(message.id, "Back")),
      404,
      problemTypes.notFound,
    );
    await expectStatus(call(family, member, calls.deleteMessage(message.id)), 204);

    expect(await messagesOf(family, member, id)).toEqual([deleted]);
    expect(family.published).toEqual([]);
  });
});

describe("members picked", () => {
  it("answers validation-failed with member-not-found for a removed or unknown member", async () => {
    const family = await chatFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ann = await family.makeSignedInMember({ role: "child" });
    const gone = await family.makeSignedInMember({ role: "child" });
    await removeMember(family, admin, gone);
    const room = await makePrivateRoom(family, ann, [admin]);

    for (const memberId of [gone.member.id, randomUUID()]) {
      for (const request of [
        calls.createPrivateRoom("Secret", [admin.member.id, memberId]),
        calls.openDirectMessage(memberId),
        calls.addMembers(room.id, [memberId]),
      ]) {
        const response = await call(family, ann, request);
        expectProblem(response, 422, problemTypes.validationFailed);
        expect(response.json<{ reasons: string[] }>().reasons).toEqual(["member-not-found"]);
      }
    }
    expect((await listed(family, ann)).map((each) => each.id)).toEqual([
      expect.any(String),
      room.id,
    ]);
  });

  it("answers validation-failed to a direct message to oneself, or a private room with nobody else", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    expectProblem(
      await call(family, ann, calls.openDirectMessage(ann.member.id)),
      422,
      problemTypes.validationFailed,
    );
    expectProblem(
      await call(family, ann, calls.createPrivateRoom("Alone", [ann.member.id])),
      422,
      problemTypes.validationFailed,
    );
  });
});

describe("a closed direct message", () => {
  it("takes no new message once the other member is removed, while its author may still edit and delete theirs", async () => {
    const family = await chatFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const direct = await openDirect(family, ann, ben);
    const own = await post(family, ann, direct.id);
    family.clock.advance({ ms: 1 });
    const other = await post(family, ann, direct.id, "Second");
    family.clock.advance({ ms: 1 });
    await post(family, ben, direct.id, "Theirs");

    await removeMember(family, admin, ben);

    expect(await answered(call(family, ann, calls.getConversation(direct.id)))).toMatchObject({
      memberIds: [ann.member.id, ben.member.id],
      closed: true,
      can: { post: false, rename: false, delete: false, addMembers: false, leave: false },
    });
    expectProblem(
      await call(family, ann, calls.postMessage(direct.id, "Hello?")),
      409,
      problemTypes.conversationClosed,
    );
    await answered(call(family, ann, calls.editMessage(own.id, "Edited")));
    await expectStatus(call(family, ann, calls.deleteMessage(other.id)), 204);
    expect((await messagesOf(family, ann, direct.id)).map((message) => message.text)).toEqual([
      "Theirs",
      "",
      "Edited",
    ]);
  });
});

describe("switched off and permissions", () => {
  it("answers every route module-switched-off, and keeps the chat for when it is on", async () => {
    const family = await chatFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const { id } = await general(family, admin);
    const message = await post(family, admin, id);
    const switchTo = async (on: boolean) => {
      await expectStatus(
        call(family, admin, {
          method: "PUT",
          url: `/api/v1/modules/${CHAT_MODULE_KEY}/switch`,
          payload: { on },
        }),
        200,
      );
    };

    await switchTo(false);
    for (const route of everyRoute(id, message.id, admin.member.id)) {
      expectProblem(await call(family, admin, route.call), 404, problemTypes.moduleSwitchedOff);
    }

    await switchTo(true);
    expect((await messagesOf(family, admin, id)).map((each) => each.id)).toEqual([message.id]);
  });

  it("lets view read only, refuses none everything, and keeps memberships for when the permission comes back", async () => {
    const family = await chatFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const room = await makePrivateRoom(family, child, [parent]);
    const message = await post(family, child, room.id);

    await setPermission(family, parent, child, "view");
    const routes = everyRoute(room.id, message.id, parent.member.id);
    for (const route of routes.filter((each) => !each.writes)) {
      expect((await call(family, child, route.call)).statusCode, route.name).toBe(200);
    }
    for (const route of routes.filter((each) => each.writes)) {
      expectProblem(
        await call(family, child, route.call),
        403,
        problemTypes.modulePermissionTooLow,
      );
    }
    expect(
      (await answered<ChatConversation>(call(family, child, calls.getConversation(room.id)))).can,
    ).toEqual({ post: false, rename: false, delete: false, addMembers: false, leave: false });

    await setPermission(family, parent, child, "none");
    for (const route of routes) {
      expectProblem(
        await call(family, child, route.call),
        403,
        problemTypes.modulePermissionTooLow,
      );
    }

    await setPermission(family, parent, child, "edit");
    expect((await listed(family, child)).map((each) => each.id)).toContain(room.id);
    expect((await messagesOf(family, child, room.id)).map((each) => each.id)).toEqual([message.id]);
  });
});

describe("live events", () => {
  it("send each change to its audience, after the commit", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "parent" });
    const cat = await family.makeSignedInMember({ role: "child" });
    const { id: generalId } = await general(family, ann);
    // Listing, and so making General, publishes nothing.
    expect(family.published).toEqual([]);

    const room = await makeRoom(family, ann);
    await answered(call(family, ben, calls.renameConversation(room.id, "Summer")));
    const inGeneral = await post(family, ann, generalId);
    await answered(call(family, ann, calls.editMessage(inGeneral.id, "Edited")));
    await expectStatus(call(family, ann, calls.deleteMessage(inGeneral.id)), 204);
    await expectStatus(call(family, ann, calls.deleteConversation(room.id)), 204);
    const secret = await makePrivateRoom(family, ann, [ben]);
    await answered(call(family, ann, calls.renameConversation(secret.id, "Hush")));
    const inSecret = await post(family, ann, secret.id);
    await answered(call(family, ann, calls.addMembers(secret.id, [cat.member.id])));
    await expectStatus(call(family, ben, calls.leaveConversation(secret.id)), 204);
    await expectStatus(call(family, ann, calls.deleteMessage(inSecret.id)), 204);
    const direct = await openDirect(family, ann, cat);
    await openDirect(family, cat, ann, 200);
    const inDirect = await post(family, cat, direct.id);
    await expectStatus(call(family, ann, calls.leaveConversation(secret.id)), 204);
    await expectStatus(call(family, cat, calls.leaveConversation(secret.id)), 204);

    expect(family.published).toEqual([
      { event: conversationEvent(conversationShownEvent.type, room.id), options: toModule },
      { event: conversationEvent(conversationChangedEvent.type, room.id), options: toModule },
      {
        event: messageEvent(messagePostedEvent.type, generalId, inGeneral.id),
        options: toModule,
      },
      {
        event: messageEvent(messageEditedEvent.type, generalId, inGeneral.id),
        options: toModule,
      },
      {
        event: messageEvent(messageDeletedEvent.type, generalId, inGeneral.id),
        options: toModule,
      },
      { event: conversationEvent(conversationHiddenEvent.type, room.id), options: toModule },
      {
        event: conversationEvent(conversationShownEvent.type, secret.id),
        options: toMembers(ann, ben),
      },
      {
        event: conversationEvent(conversationChangedEvent.type, secret.id),
        options: toMembers(ann, ben),
      },
      {
        event: messageEvent(messagePostedEvent.type, secret.id, inSecret.id),
        options: toMembers(ann, ben),
      },
      // The member added is shown it; the others hear it changed.
      { event: conversationEvent(conversationShownEvent.type, secret.id), options: toMembers(cat) },
      {
        event: conversationEvent(conversationChangedEvent.type, secret.id),
        options: toMembers(ann, ben),
      },
      // The member leaving no longer sees it; the rest hear it changed.
      {
        event: conversationEvent(conversationHiddenEvent.type, secret.id),
        options: toMembers(ben),
      },
      {
        event: conversationEvent(conversationChangedEvent.type, secret.id),
        options: toMembers(ann, cat),
      },
      {
        event: messageEvent(messageDeletedEvent.type, secret.id, inSecret.id),
        options: toMembers(ann, cat),
      },
      {
        event: conversationEvent(conversationShownEvent.type, direct.id),
        options: toMembers(ann, cat),
      },
      {
        event: messageEvent(messagePostedEvent.type, direct.id, inDirect.id),
        options: toMembers(ann, cat),
      },
      {
        event: conversationEvent(conversationHiddenEvent.type, secret.id),
        options: toMembers(ann),
      },
      {
        event: conversationEvent(conversationChangedEvent.type, secret.id),
        options: toMembers(cat),
      },
      // The last one out deletes it, and alone hears it hidden.
      {
        event: conversationEvent(conversationHiddenEvent.type, secret.id),
        options: toMembers(cat),
      },
    ]);
    expect(family.publishedInTransaction).toEqual([]);
  });

  it("publishes nothing for a change refused", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const room = await makeRoom(family, ann);
    const message = await post(family, ann, room.id);
    family.published.splice(0);

    expectProblem(
      await call(family, ben, calls.deleteConversation(room.id)),
      403,
      problemTypes.forbidden,
    );
    expectProblem(
      await call(family, ben, calls.editMessage(message.id, "Mine")),
      403,
      problemTypes.forbidden,
    );
    expectProblem(
      await call(family, ann, calls.postMessage(randomUUID(), "Hello")),
      404,
      problemTypes.notFound,
    );
    expect(family.published).toEqual([]);
  });

  it("reach a private room's member's socket and never a non-member's", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const room = await makePrivateRoom(family, ann, [ben]);
    await family.app.listen({ host: "127.0.0.1", port: 0 });
    const address = family.app.server.address();
    if (address === null || typeof address === "string") throw new Error("Not listening on a port");
    const url = `ws://127.0.0.1:${String(address.port)}`;
    const member = await connect(url, ben);
    const outsider = await connect(url, admin);

    const message = await post(family, ann, room.id);

    const posted = {
      type: messagePostedEvent.type,
      conversationId: room.id,
      messageId: message.id,
    };
    expect(await member.drain()).toEqual([expect.objectContaining(posted)]);
    expect(await outsider.drain()).toEqual([]);
  });
});

describe("a removed member", () => {
  it("leaves their private rooms, deleting one left empty, and closes their direct messages", async () => {
    const family = await chatFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const shared = await makePrivateRoom(family, ann, [ben]);
    const alone = await makePrivateRoom(family, ann, [ben]);
    await expectStatus(call(family, ben, calls.leaveConversation(alone.id)), 204);
    await post(family, ann, alone.id);
    const familyRoom = await makeRoom(family, ann);
    const direct = await openDirect(family, ben, ann);
    const { id: generalId } = await general(family, ann);
    const theirs = await post(family, ann, generalId);
    family.published.splice(0);

    await removeMember(family, admin, ann);

    expect(await answered(call(family, ben, calls.getConversation(shared.id)))).toMatchObject({
      memberIds: [ben.member.id],
      closed: false,
    });
    expect(
      family.database.sqlite
        .prepare("SELECT count(*) AS n FROM chat_conversations WHERE id = ?")
        .get(alone.id),
    ).toEqual({ n: 0 });
    expect(await answered(call(family, ben, calls.getConversation(direct.id)))).toMatchObject({
      memberIds: [ben.member.id, ann.member.id],
      closed: true,
    });
    expect(await answered(call(family, ben, calls.getConversation(familyRoom.id)))).toMatchObject({
      createdBy: ann.member.id,
    });
    expect(await messagesOf(family, ben, generalId)).toEqual([
      { ...theirs, can: { edit: false, delete: false } },
    ]);
    expect(family.published).toHaveLength(2);
    expect(family.published).toEqual(
      expect.arrayContaining([
        {
          event: { type: conversationChangedEvent.type, conversationId: shared.id },
          options: toMembers(ben),
        },
        {
          event: { type: conversationChangedEvent.type, conversationId: direct.id },
          options: toMembers(ben),
        },
      ]),
    );
    expect(family.publishedInTransaction).toEqual([]);
  });
});

/** A live-updates socket subscribed to chat's events, keeping every message it gets. */
class ChatSocket {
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
   * Subscribes again and answers the chat events that came before the reply: the server answers
   * after anything it sent before, so nothing else is on its way.
   */
  async drain(): Promise<unknown[]> {
    const start = this.messages.length;
    this.#socket.send(JSON.stringify({ type: "subscribe", events: [messagePostedEvent.type] }));
    while (!this.messages.slice(start).some((message) => message.type === "subscribed")) {
      await new Promise<void>((resolve) => this.#waiters.push(resolve));
    }
    return this.messages
      .splice(0)
      .flatMap((message) =>
        message.type === "event" && message.event.type.startsWith(`${CHAT_MODULE_KEY}.`)
          ? [message.event]
          : [],
      );
  }
}

async function connect(url: string, member: SignedInTestMember): Promise<ChatSocket> {
  const socket = new WebSocket(`${url}${EVENTS_PATH}`, {
    headers: { cookie: member.cookie, origin: apiHeaders.origin },
  });
  sockets.push(socket);
  await new Promise((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });
  const changes = new ChatSocket(socket);
  await changes.drain();
  return changes;
}
