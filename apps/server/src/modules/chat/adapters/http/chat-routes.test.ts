import { randomUUID } from "node:crypto";
import {
  CHAT_MODULE_KEY,
  chatEvents,
  conversationChangedEvent,
  conversationHiddenEvent,
  conversationShownEvent,
  EVENTS_PATH,
  LAST_MESSAGE_TEXT_MAX_LENGTH,
  MESSAGE_TEXT_MAX_LENGTH,
  mentionToken,
  messageDeletedEvent,
  messageEditedEvent,
  messagePostedEvent,
  MESSAGES_PAGE_SIZE,
  pinsChangedEvent,
  problemMediaType,
  problemTypes,
  reactionsChangedEvent,
  readPositionChangedEvent,
  REPLY_EXCERPT_MAX_LENGTH,
  serverMessageSchema,
  typingEvent,
  type ChatConversation,
  type ChatMessage,
  type ChatPin,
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
import { LAST_MESSAGE_TEXT_MAX_LENGTH as SERVER_LAST_MESSAGE_TEXT_MAX_LENGTH } from "../../domain/last-message.ts";
import { REPLY_EXCERPT_MAX_LENGTH as SERVER_REPLY_EXCERPT_MAX_LENGTH } from "../../domain/replies.ts";
import { chatModule } from "../../index.ts";
import { UNKNOWN_REACTION_REASON } from "./problems.ts";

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
  searchMessages: (id: string, query = "hello"): Call => ({
    method: "GET",
    url: `${BASE}/messages/search?query=${query}&conversationId=${id}`,
  }),
  listFiles: (id: string): Call => ({ method: "GET", url: `${BASE}/conversations/${id}/files` }),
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
  postReply: (id: string, text: string, replyToId: string): Call => ({
    method: "POST",
    url: `${BASE}/conversations/${id}/messages`,
    payload: { text, replyToId },
  }),
  // An emoji goes in the path URL-encoded, as a client sends it.
  addReaction: (id: string, emoji: string): Call => ({
    method: "PUT",
    url: `${BASE}/messages/${id}/reactions/${encodeURIComponent(emoji)}`,
  }),
  removeReaction: (id: string, emoji: string): Call => ({
    method: "DELETE",
    url: `${BASE}/messages/${id}/reactions/${encodeURIComponent(emoji)}`,
  }),
  pinMessage: (id: string): Call => ({ method: "PUT", url: `${BASE}/messages/${id}/pin` }),
  unpinMessage: (id: string): Call => ({ method: "DELETE", url: `${BASE}/messages/${id}/pin` }),
  listPins: (id: string): Call => ({ method: "GET", url: `${BASE}/conversations/${id}/pins` }),
  sendTyping: (id: string): Call => ({ method: "POST", url: `${BASE}/conversations/${id}/typing` }),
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
    { name: "searchMessages", call: calls.searchMessages(conversationId) },
    { name: "listFiles", call: calls.listFiles(conversationId) },
    { name: "postMessage", call: calls.postMessage(conversationId, "Hello") },
    { name: "editMessage", call: calls.editMessage(messageId, "Changed") },
    { name: "deleteMessage", call: calls.deleteMessage(messageId) },
    { name: "postReply", call: calls.postReply(conversationId, "Yes", messageId) },
    { name: "addReaction", call: calls.addReaction(messageId, "👍") },
    { name: "removeReaction", call: calls.removeReaction(messageId, "👍") },
    { name: "pinMessage", call: calls.pinMessage(messageId) },
    { name: "unpinMessage", call: calls.unpinMessage(messageId) },
    { name: "listPins", call: calls.listPins(conversationId) },
    { name: "sendTyping", call: calls.sendTyping(conversationId) },
  ];
}

/** Every route, the reads marked: they need view, the rest edit. */
function everyRoute(
  conversationId: string,
  messageId: string,
  memberId: string,
): { readonly name: string; readonly call: Call; readonly writes: boolean }[] {
  const reads = new Set([
    "getConversation",
    "listMessages",
    "searchMessages",
    "listFiles",
    "listPins",
  ]);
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
/** What any member with edit may do with a message not deleted, in a conversation not closed. */
const ON_MESSAGE = { reply: true, react: true, pin: true };
const NONE_ON_MESSAGE = { reply: false, react: false, pin: false };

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
      lastMessage: null,
      memberIds: [],
      closed: false,
      pinnedCount: 0,
      unreadCount: 0,
      lastReadMessageId: null,
      firstUnreadMessageId: null,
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

  it("lists each conversation with its last message: the first line, cut with a mention kept whole, past a deleted one", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const room = await makeRoom(family, ann, "Plans");
    const quiet = await makeRoom(family, ben, "Quiet");
    const postedAt = family.clock.now().toISOString();
    const long = `${"x".repeat(120)}${mentionToken(ben.member.id)} and more\nSecond line`;
    const kept = await post(family, ann, room.id, long);
    family.clock.advance({ ms: 1000 });
    const gone = await post(family, ben, room.id, "Deleted soon");
    await expectStatus(call(family, ben, calls.deleteMessage(gone.id)), 204);

    const conversations = await listed(family, ben);
    expect(conversations.find((each) => each.id === room.id)?.lastMessage).toEqual({
      id: kept.id,
      authorId: ann.member.id,
      // The mention the 140th character falls in is kept whole.
      text: `${"x".repeat(120)}${mentionToken(ben.member.id)}`,
      fileCount: 0,
      link: null,
      createdAt: postedAt,
    });
    expect(conversations.find((each) => each.id === quiet.id)?.lastMessage).toBeNull();
    expect(SERVER_LAST_MESSAGE_TEXT_MAX_LENGTH).toBe(LAST_MESSAGE_TEXT_MAX_LENGTH);

    family.clock.advance({ ms: 1000 });
    const shortAt = family.clock.now().toISOString();
    const short = await post(family, ben, room.id, "Beach?\r\nOr mountains?");
    expect(
      (await answered<ChatConversation>(call(family, ann, calls.getConversation(room.id))))
        .lastMessage,
    ).toEqual({
      id: short.id,
      authorId: ben.member.id,
      text: "Beach?",
      fileCount: 0,
      link: null,
      createdAt: shortAt,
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
      files: [],
      link: null,
      createdAt: postedAt,
      editedAt: null,
      deletedAt: null,
      replyTo: null,
      mentionIds: [],
      reactions: [],
      pinned: null,
      poll: null,
      can: { edit: true, delete: true, ...ON_MESSAGE },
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
      { ...edited, can: { edit: false, delete: true, ...ON_MESSAGE } },
    ]);

    await expectStatus(call(family, parent, calls.deleteMessage(message.id)), 204);
    const [deleted] = await messagesOf(family, child, room.id);
    expect(deleted).toEqual({
      ...edited,
      text: "",
      deletedAt: family.clock.now().toISOString(),
      can: { edit: false, delete: false, ...NONE_ON_MESSAGE },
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
      { ...message, can: { edit: false, delete: false, ...ON_MESSAGE } },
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

describe("a closed direct message's messages", () => {
  it("take no reply, reaction, pin or typing, answering conversation-closed", async () => {
    const family = await chatFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const direct = await openDirect(family, ann, ben);
    const message = await post(family, ann, direct.id);
    await expectStatus(call(family, ann, calls.addReaction(message.id, "👍")), 204);
    await expectStatus(call(family, ann, calls.pinMessage(message.id)), 204);
    await removeMember(family, admin, ben);
    family.published.splice(0);

    for (const request of [
      calls.postReply(direct.id, "Hello?", message.id),
      calls.addReaction(message.id, "❤️"),
      calls.removeReaction(message.id, "👍"),
      calls.pinMessage(message.id),
      calls.unpinMessage(message.id),
      calls.sendTyping(direct.id),
    ]) {
      expectProblem(await call(family, ann, request), 409, problemTypes.conversationClosed);
    }
    // Its pins are still read, and its messages keep their reactions and pins.
    expect((await pinsOf(family, ann, direct.id)).map((pin) => pin.message.id)).toEqual([
      message.id,
    ]);
    expect((await messagesOf(family, ann, direct.id))[0]).toMatchObject({
      reactions: [{ emoji: "👍", memberIds: [ann.member.id] }],
      pinned: { by: ann.member.id },
      can: { edit: true, delete: true, ...NONE_ON_MESSAGE },
    });
    expect(family.published).toEqual([]);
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
      { ...theirs, can: { edit: false, delete: false, ...ON_MESSAGE } },
    ]);
    // Her post in General had moved her read position there, which went with her.
    expect(family.published).toHaveLength(3);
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
        {
          event: {
            type: readPositionChangedEvent.type,
            conversationId: generalId,
            memberId: ann.member.id,
          },
          options: toModule,
        },
      ]),
    );
    expect(family.publishedInTransaction).toEqual([]);
  });
});

async function pinsOf(
  family: Family,
  member: SignedInTestMember,
  conversationId: string,
): Promise<ChatPin[]> {
  return (await answered<{ pins: ChatPin[] }>(call(family, member, calls.listPins(conversationId))))
    .pins;
}

describe("replies", () => {
  it("quote the start of the message they answer, which an edit keeps and a delete empties", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const room = await makeRoom(family, ann);
    const long = `${mentionToken(ben.member.id)} ${"a".repeat(300)}`;
    const original = await post(family, ann, room.id, long);

    const reply = await answered<ChatMessage>(
      call(family, ben, calls.postReply(room.id, "Sure", original.id)),
      201,
    );
    const quote = {
      messageId: original.id,
      authorId: ann.member.id,
      // The first 200 characters, the mention token kept as it is.
      text: long.slice(0, REPLY_EXCERPT_MAX_LENGTH),
      fileCount: 0,
      firstFileName: null,
      link: null,
      deleted: false,
    };
    expect(reply.replyTo).toEqual(quote);
    expect(SERVER_REPLY_EXCERPT_MAX_LENGTH).toBe(REPLY_EXCERPT_MAX_LENGTH);
    expect(original.replyTo).toBeNull();

    const edited = await answered<ChatMessage>(
      call(family, ben, calls.editMessage(reply.id, "No")),
    );
    expect(edited.replyTo).toEqual(quote);

    await expectStatus(call(family, ann, calls.deleteMessage(original.id)), 204);
    const shown = (await messagesOf(family, ben, room.id)).find((each) => each.id === reply.id);
    expect(shown?.replyTo).toEqual({ ...quote, text: null, deleted: true });
  });

  it("answer not-found for a message deleted, unknown or in another conversation", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const room = await makeRoom(family, ann);
    const other = await makeRoom(family, ann, "Other");
    const elsewhere = await post(family, ann, other.id);
    const deleted = await post(family, ann, room.id);
    await expectStatus(call(family, ann, calls.deleteMessage(deleted.id)), 204);
    family.published.splice(0);

    for (const target of [elsewhere.id, deleted.id, randomUUID()]) {
      expectProblem(
        await call(family, ann, calls.postReply(room.id, "Hm", target)),
        404,
        problemTypes.notFound,
      );
    }
    expect(await messagesOf(family, ann, room.id)).toHaveLength(1);
    expect(family.published).toEqual([]);
  });
});

describe("mentions", () => {
  it("keep only active members of the audience but the author, worked out again on edit", async () => {
    const family = await chatFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const cat = await family.makeSignedInMember({ role: "child" });
    const dan = await family.makeSignedInMember({ role: "child" });
    const room = await makeRoom(family, ann);
    const secret = await makePrivateRoom(family, ann, [ben]);
    await removeMember(family, admin, dan);
    const text = [ann, ben, cat, dan]
      .map((member) => mentionToken(member.member.id))
      .concat(mentionToken(randomUUID()))
      .join(" ");

    const inRoom = await post(family, ann, room.id, text);
    expect(inRoom.text).toBe(text);
    expect(inRoom.mentionIds).toEqual([ben.member.id, cat.member.id]);
    expect((await post(family, ann, secret.id, text)).mentionIds).toEqual([ben.member.id]);

    const edited = await answered<ChatMessage>(
      call(family, ann, calls.editMessage(inRoom.id, `Only ${mentionToken(cat.member.id)}`)),
    );
    expect(edited.mentionIds).toEqual([cat.member.id]);
    expect((await messagesOf(family, ben, room.id))[0]?.mentionIds).toEqual([cat.member.id]);
  });

  it("count their tokens in the message's 4,000 characters", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const room = await makeRoom(family, ann);
    const token = mentionToken(ben.member.id);
    const fits = `${token}${"x".repeat(MESSAGE_TEXT_MAX_LENGTH - token.length)}`;

    expect((await post(family, ann, room.id, fits)).mentionIds).toEqual([ben.member.id]);
    expectProblem(
      await call(family, ann, calls.postMessage(room.id, `${fits}x`)),
      400,
      problemTypes.validationFailed,
    );
  });
});

describe("reactions", () => {
  it("give several emoji a member, each once, listed in the order first given", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "parent" });
    const room = await makeRoom(family, ann);
    const message = await post(family, ann, room.id);
    family.published.splice(0);

    // The red heart carries U+FE0F, and comes URL-encoded like any other.
    for (const [member, emoji] of [
      [ben, "❤️"],
      [ann, "👍"],
      [ben, "👍"],
      [ben, "❤️"],
    ] as const) {
      await expectStatus(call(family, member, calls.addReaction(message.id, emoji)), 204);
    }
    expect((await messagesOf(family, ann, room.id))[0]?.reactions).toEqual([
      { emoji: "❤️", memberIds: [ben.member.id] },
      { emoji: "👍", memberIds: [ann.member.id, ben.member.id] },
    ]);

    await expectStatus(call(family, ben, calls.removeReaction(message.id, "❤️")), 204);
    await expectStatus(call(family, ben, calls.removeReaction(message.id, "❤️")), 204);
    expect((await messagesOf(family, ann, room.id))[0]?.reactions).toEqual([
      { emoji: "👍", memberIds: [ann.member.id, ben.member.id] },
    ]);

    // Giving one again, or taking off one that isn't there, tells nobody.
    const changed = {
      event: messageEvent(reactionsChangedEvent.type, room.id, message.id),
      options: toModule,
    };
    expect(family.published).toEqual([changed, changed, changed, changed]);
    expect(family.publishedInTransaction).toEqual([]);
  });

  it("answer validation-failed with unknown-reaction for an emoji outside the set", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const room = await makeRoom(family, ann);
    const message = await post(family, ann, room.id);
    family.published.splice(0);

    for (const emoji of ["🦄", "❤", "x"]) {
      for (const request of [
        calls.addReaction(message.id, emoji),
        calls.removeReaction(message.id, emoji),
      ]) {
        const response = await call(family, ann, request);
        expectProblem(response, 422, problemTypes.validationFailed);
        expect(response.json<{ reasons: string[] }>().reasons).toEqual([UNKNOWN_REACTION_REASON]);
      }
    }
    expect(family.published).toEqual([]);
  });

  it("answer not-found for a deleted message, and go with it", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const room = await makeRoom(family, ann);
    const message = await post(family, ann, room.id);
    await expectStatus(call(family, ann, calls.addReaction(message.id, "👍")), 204);
    await expectStatus(call(family, ann, calls.deleteMessage(message.id)), 204);

    for (const request of [
      calls.addReaction(message.id, "👍"),
      calls.removeReaction(message.id, "👍"),
    ]) {
      expectProblem(await call(family, ann, request), 404, problemTypes.notFound);
    }
    expect((await messagesOf(family, ann, room.id))[0]).toMatchObject({
      reactions: [],
      can: { edit: false, delete: false, ...NONE_ON_MESSAGE },
    });
  });
});

describe("pins", () => {
  it("pin a message once, list the latest pinned first, and let anyone unpin", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const room = await makeRoom(family, ann);
    const first = await post(family, ann, room.id, "First");
    family.clock.advance({ ms: 1 });
    const second = await post(family, ann, room.id, "Second");
    family.published.splice(0);

    await expectStatus(call(family, ann, calls.pinMessage(first.id)), 204);
    const firstPinnedAt = family.clock.now().toISOString();
    family.clock.advance({ ms: 1000 });
    await expectStatus(call(family, ben, calls.pinMessage(second.id)), 204);
    const secondPinnedAt = family.clock.now().toISOString();
    await expectStatus(call(family, ann, calls.pinMessage(second.id)), 204);

    expect(await pinsOf(family, ann, room.id)).toEqual([
      {
        message: { ...second, pinned: { by: ben.member.id, at: secondPinnedAt } },
        pinnedBy: ben.member.id,
        pinnedAt: secondPinnedAt,
      },
      {
        message: { ...first, pinned: { by: ann.member.id, at: firstPinnedAt } },
        pinnedBy: ann.member.id,
        pinnedAt: firstPinnedAt,
      },
    ]);
    expect(
      (await answered<ChatConversation>(call(family, ann, calls.getConversation(room.id))))
        .pinnedCount,
    ).toBe(2);

    // Ben unpins Ann's pin; unpinning again changes nothing.
    await expectStatus(call(family, ben, calls.unpinMessage(first.id)), 204);
    await expectStatus(call(family, ben, calls.unpinMessage(first.id)), 204);
    expect((await pinsOf(family, ben, room.id)).map((pin) => pin.message.id)).toEqual([second.id]);
    expect((await messagesOf(family, ben, room.id)).map((each) => each.pinned)).toEqual([
      { by: ben.member.id, at: secondPinnedAt },
      null,
    ]);

    // Deleting a pinned message unpins it, and says so.
    await expectStatus(call(family, ann, calls.deleteMessage(second.id)), 204);
    expect(await pinsOf(family, ann, room.id)).toEqual([]);
    expect((await listed(family, ann)).find((each) => each.id === room.id)?.pinnedCount).toBe(0);
    expectProblem(await call(family, ann, calls.pinMessage(second.id)), 404, problemTypes.notFound);
    expectProblem(
      await call(family, ann, calls.unpinMessage(second.id)),
      404,
      problemTypes.notFound,
    );

    const pinsChanged = (messageId: string) => ({
      event: messageEvent(pinsChangedEvent.type, room.id, messageId),
      options: toModule,
    });
    expect(family.published).toEqual([
      pinsChanged(first.id),
      pinsChanged(second.id),
      pinsChanged(first.id),
      {
        event: messageEvent(messageDeletedEvent.type, room.id, second.id),
        options: toModule,
      },
      pinsChanged(second.id),
    ]);
    expect(family.publishedInTransaction).toEqual([]);
  });
});

function typing(conversationId: string, member: SignedInTestMember) {
  return { type: typingEvent.type, conversationId, memberId: member.member.id };
}

describe("the typing line", () => {
  it("tells the audience once each 2 seconds, ephemeral, a private room's members only", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const room = await makeRoom(family, ann);
    const secret = await makePrivateRoom(family, ann, [ben]);
    family.published.splice(0);

    await expectStatus(call(family, ann, calls.sendTyping(room.id)), 204);
    family.clock.advance({ ms: 1999 });
    await expectStatus(call(family, ann, calls.sendTyping(room.id)), 204);
    await expectStatus(call(family, ben, calls.sendTyping(room.id)), 204);
    family.clock.advance({ ms: 1 });
    await expectStatus(call(family, ann, calls.sendTyping(room.id)), 204);
    await expectStatus(call(family, ann, calls.sendTyping(secret.id)), 204);

    expect(family.published).toEqual([
      { event: typing(room.id, ann), options: { ...toModule, ephemeral: true } },
      { event: typing(room.id, ben), options: { ...toModule, ephemeral: true } },
      { event: typing(room.id, ann), options: { ...toModule, ephemeral: true } },
      { event: typing(secret.id, ann), options: { ...toMembers(ann, ben), ephemeral: true } },
    ]);
  });
});

describe("replies, reactions, pins and typing in a private room", () => {
  it("send their events to its members only, after the commit", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const secret = await makePrivateRoom(family, ann, [ben]);
    const message = await post(family, ann, secret.id);
    family.published.splice(0);

    const reply = await answered<ChatMessage>(
      call(
        family,
        ben,
        calls.postReply(secret.id, `Yes ${mentionToken(ann.member.id)}`, message.id),
      ),
      201,
    );
    await expectStatus(call(family, ben, calls.addReaction(message.id, "👍")), 204);
    await expectStatus(call(family, ben, calls.removeReaction(message.id, "👍")), 204);
    await expectStatus(call(family, ben, calls.pinMessage(message.id)), 204);
    await expectStatus(call(family, ann, calls.unpinMessage(message.id)), 204);

    const toUs = toMembers(ann, ben);
    expect(family.published).toEqual([
      { event: messageEvent(messagePostedEvent.type, secret.id, reply.id), options: toUs },
      { event: messageEvent(reactionsChangedEvent.type, secret.id, message.id), options: toUs },
      { event: messageEvent(reactionsChangedEvent.type, secret.id, message.id), options: toUs },
      { event: messageEvent(pinsChangedEvent.type, secret.id, message.id), options: toUs },
      { event: messageEvent(pinsChangedEvent.type, secret.id, message.id), options: toUs },
    ]);
    expect(family.publishedInTransaction).toEqual([]);
  });

  it("reach a member's socket, typing with no sequence and never replayed, and never a non-member's", async () => {
    const family = await chatFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const cat = await family.makeSignedInMember({ role: "child" });
    const secret = await makePrivateRoom(family, ann, [ben]);
    const { id: generalId } = await general(family, ann);
    const message = await post(family, ann, secret.id);
    await setPermission(family, parent, cat, "none");
    const url = await listening(family);
    const member = await connect(url, ben);
    const outsider = await connect(url, admin);
    const withoutChat = await connect(url, cat);
    const stopped = member.position;
    if (stopped === undefined) throw new Error("The socket never subscribed");

    await expectStatus(call(family, ann, calls.addReaction(message.id, "👍")), 204);
    await expectStatus(call(family, ann, calls.pinMessage(message.id)), 204);
    await expectStatus(call(family, ann, calls.sendTyping(secret.id)), 204);
    await expectStatus(call(family, ann, calls.sendTyping(generalId)), 204);

    const kept = [
      {
        type: reactionsChangedEvent.type,
        conversationId: secret.id,
        messageId: message.id,
        occurredAt: expect.any(String),
        sequence: expect.any(Number),
      },
      {
        type: pinsChangedEvent.type,
        conversationId: secret.id,
        messageId: message.id,
        occurredAt: expect.any(String),
        sequence: expect.any(Number),
      },
    ];
    const typingIn = (conversationId: string) => ({
      type: typingEvent.type,
      conversationId,
      memberId: ann.member.id,
      occurredAt: expect.any(String),
    });
    // toEqual holds each typing event to having no sequence at all.
    expect(await member.drain()).toEqual([...kept, typingIn(secret.id), typingIn(generalId)]);
    expect(await outsider.drain()).toEqual([typingIn(generalId)]);
    expect(await withoutChat.drain()).toEqual([]);

    const resumed = await connect(url, ben);
    expect(await resumed.resume(stopped)).toEqual(kept);
  });
});

/** Where a socket stopped, to resume from. */
interface StreamPosition {
  readonly streamId: string;
  readonly sequence: number;
}

const CHAT_EVENT_TYPES = chatEvents.map((definition) => definition.type);

/** A live-updates socket subscribed to every chat event, keeping every message it gets. */
class ChatSocket {
  readonly messages: ServerMessage[] = [];
  readonly #socket: WebSocket;
  #waiters: (() => void)[] = [];
  /** How many subscribes are still unanswered among the messages kept. */
  #unanswered = 0;
  /** Where the stream stood at the last `subscribed` reply. */
  position: StreamPosition | undefined;

  constructor(socket: WebSocket) {
    this.#socket = socket;
    socket.on("message", (data: Buffer) => {
      const message = serverMessageSchema.parse(JSON.parse(data.toString()));
      if (message.type === "subscribed") {
        this.position = { streamId: message.streamId, sequence: message.sequence };
      }
      this.messages.push(message);
      for (const wake of this.#waiters.splice(0)) wake();
    });
  }

  /**
   * Subscribes again and answers the chat events that came before the reply: the server answers
   * after anything it sent before, a resume's replay too, so nothing else is on its way.
   */
  async drain(): Promise<{ [field: string]: unknown }[]> {
    this.#subscribe();
    const replies = () => this.messages.filter((message) => message.type === "subscribed").length;
    while (replies() < this.#unanswered) {
      await new Promise<void>((resolve) => this.#waiters.push(resolve));
    }
    this.#unanswered = 0;
    return this.messages
      .splice(0)
      .flatMap((message) =>
        message.type === "event" && message.event.type.startsWith(`${CHAT_MODULE_KEY}.`)
          ? [message.event]
          : [],
      );
  }

  /** Subscribes resuming where another socket stopped, and answers the events replayed. */
  async resume(from: StreamPosition): Promise<{ [field: string]: unknown }[]> {
    this.#subscribe(from);
    return this.drain();
  }

  close(): void {
    this.#socket.close();
  }

  #subscribe(resume?: StreamPosition): void {
    this.#unanswered += 1;
    this.#socket.send(
      JSON.stringify({
        type: "subscribe",
        events: CHAT_EVENT_TYPES,
        ...(resume === undefined ? {} : { resume }),
      }),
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

/** The family's app listening on a port, as sockets need it; answers its WebSocket address. */
async function listening(family: Family): Promise<string> {
  await family.app.listen({ host: "127.0.0.1", port: 0 });
  const address = family.app.server.address();
  if (address === null || typeof address === "string") throw new Error("Not listening on a port");
  return `ws://127.0.0.1:${String(address.port)}`;
}
