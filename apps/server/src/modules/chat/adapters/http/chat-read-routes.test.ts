import { createECDH, randomBytes, randomUUID } from "node:crypto";
import {
  CHAT_MODULE_KEY,
  chatEvents,
  EVENTS_PATH,
  mentionToken,
  notificationsRoutes,
  problemMediaType,
  problemTypes,
  readPositionChangedEvent,
  serverMessageSchema,
  webPushRoutes,
  type ChatConversation,
  type ChatMessage,
  type ChatReadPosition,
  type Notification,
  type NotificationPage,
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
}

const families: Family[] = [];
const sockets: WebSocket[] = [];

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.close();
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

/**
 * A family on the instance's modules and the real notifications platform, whose chat records what
 * it publishes before passing it on to the platform's port.
 */
async function chatFamily(): Promise<ChatFamily> {
  const published: Published[] = [];
  const recording: ModuleFactory = (platform) =>
    chatModule({
      ...platform,
      liveEvents: {
        publish(event, options) {
          published.push({ event, options });
          platform.liveEvents.publish(event, options);
        },
      },
    });
  const family = await makeFamily({
    modules: instanceModules.map((module) => (module === chatModule ? recording : module)),
  });
  families.push(family);
  return { ...family, published };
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
  postMessage: (id: string, text: string): Call => ({
    method: "POST",
    url: `${BASE}/conversations/${id}/messages`,
    payload: { text },
  }),
  deleteMessage: (id: string): Call => ({ method: "DELETE", url: `${BASE}/messages/${id}` }),
  markRead: (id: string, messageId: string): Call => ({
    method: "PUT",
    url: `${BASE}/conversations/${id}/read`,
    payload: { messageId },
  }),
  listReadPositions: (id: string): Call => ({
    method: "GET",
    url: `${BASE}/conversations/${id}/read-positions`,
  }),
  unreadCount: (): Call => ({ method: "GET", url: `${BASE}/unread-count` }),
};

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

async function conversationAs(
  family: Family,
  member: SignedInTestMember,
  conversationId: string,
): Promise<ChatConversation> {
  return answered<ChatConversation>(call(family, member, calls.getConversation(conversationId)));
}

/** How far the member read the conversation, as its page and the list both show it. */
async function readingOf(
  family: Family,
  member: SignedInTestMember,
  conversationId: string,
): Promise<Pick<ChatConversation, "unreadCount" | "lastReadMessageId" | "firstUnreadMessageId">> {
  const { unreadCount, lastReadMessageId, firstUnreadMessageId } = await conversationAs(
    family,
    member,
    conversationId,
  );
  const inList = (await listed(family, member)).find((each) => each.id === conversationId);
  expect(inList).toMatchObject({ unreadCount, lastReadMessageId, firstUnreadMessageId });
  return { unreadCount, lastReadMessageId, firstUnreadMessageId };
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
): Promise<ChatConversation> {
  return answered<ChatConversation>(
    call(family, member, calls.openDirectMessage(other.member.id)),
    201,
  );
}

/** Posts a message a second after the last thing, so every message has a moment of its own. */
async function post(
  family: Family,
  member: SignedInTestMember,
  conversationId: string,
  text = "Hello",
): Promise<ChatMessage> {
  family.clock.advance({ ms: 1000 });
  return answered<ChatMessage>(call(family, member, calls.postMessage(conversationId, text)), 201);
}

async function markRead(
  family: Family,
  member: SignedInTestMember,
  conversationId: string,
  messageId: string,
): Promise<{ lastReadMessageId: string; unreadCount: number }> {
  return answered(call(family, member, calls.markRead(conversationId, messageId)));
}

async function readPositionsOf(
  family: Family,
  member: SignedInTestMember,
  conversationId: string,
): Promise<ChatReadPosition[]> {
  return (
    await answered<{ readPositions: ChatReadPosition[] }>(
      call(family, member, calls.listReadPositions(conversationId)),
    )
  ).readPositions.toSorted((left, right) => left.memberId.localeCompare(right.memberId));
}

async function unreadCountOf(family: Family, member: SignedInTestMember): Promise<number> {
  return (await answered<{ count: number }>(call(family, member, calls.unreadCount()))).count;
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

async function switchChat(family: Family, admin: SignedInTestMember, on: boolean): Promise<void> {
  await expectStatus(
    call(family, admin, {
      method: "PUT",
      url: `/api/v1/modules/${CHAT_MODULE_KEY}/switch`,
      payload: { on },
    }),
    200,
  );
}

/** The member's notifications, newest first, as the notifications list gives them. */
async function notificationsOf(
  family: Family,
  member: SignedInTestMember,
): Promise<Notification[]> {
  return (
    await answered<NotificationPage>(
      call(family, member, { method: "GET", url: notificationsRoutes.listNotifications.path }),
    )
  ).notifications;
}

/** The member's chat notifications, by type and item, with whether each is read. */
async function chatNotificationsOf(
  family: Family,
  member: SignedInTestMember,
): Promise<{ type: string; itemId: string | null; read: boolean }[]> {
  return (await notificationsOf(family, member))
    .filter((notification) => notification.moduleKey === CHAT_MODULE_KEY)
    .map(({ type, itemId, readAt }) => ({ type, itemId, read: readAt !== null }));
}

const ROOM_MESSAGE = "chat.room-message";
const PRIVATE_MESSAGE = "chat.private-message";
const MENTION = "chat.mention";

function unread(type: string, itemId: string) {
  return { type, itemId, read: false };
}

function readOne(type: string, itemId: string) {
  return { type, itemId, read: true };
}

function toMembers(...members: readonly SignedInTestMember[]): PublishOptions {
  return { audience: { kind: "members", memberIds: members.map((each) => each.member.id) } };
}

const toModule: PublishOptions = { audience: { kind: "module" } };

function readPositionChanged(conversationId: string, member: SignedInTestMember) {
  return { type: readPositionChangedEvent.type, conversationId, memberId: member.member.id };
}

/** The read-position events the module published, emptying the record. */
function takeReadEvents(family: ChatFamily): Published[] {
  return family.published
    .splice(0)
    .filter((each) => each.event.type === readPositionChangedEvent.type);
}

/** Members made, then a second, so nothing they see later was posted the moment they joined. */
async function madeMembers(
  family: Family,
  roles: readonly ("parent" | "child")[],
): Promise<SignedInTestMember[]> {
  const made: SignedInTestMember[] = [];
  for (const role of roles) made.push(await family.makeSignedInMember({ role }));
  family.clock.advance({ ms: 1000 });
  return made;
}

function both<Item>(items: readonly Item[]): [Item, Item] {
  const [first, second] = items;
  if (first === undefined || second === undefined) throw new Error("Two were expected");
  return [first, second];
}

function three<Item>(items: readonly Item[]): [Item, Item, Item] {
  const [first, second, third] = items;
  if (first === undefined || second === undefined || third === undefined) {
    throw new Error("Three were expected");
  }
  return [first, second, third];
}

describe("marking a conversation read", () => {
  it("moves the caller's position forward only, answering where it is, and tells the audience once", async () => {
    const family = await chatFamily();
    const [ann, ben] = both(await madeMembers(family, ["child", "child"]));
    const { id } = await general(family, ann);
    const first = await post(family, ann, id);
    const second = await post(family, ann, id);
    const third = await post(family, ann, id);
    family.published.splice(0);

    expect(await markRead(family, ben, id, second.id)).toEqual({
      lastReadMessageId: second.id,
      unreadCount: 1,
    });
    expect(takeReadEvents(family)).toEqual([
      { event: readPositionChanged(id, ben), options: toModule },
    ]);

    // An earlier message, or the same one, changes nothing and tells nobody.
    expect(await markRead(family, ben, id, first.id)).toEqual({
      lastReadMessageId: second.id,
      unreadCount: 1,
    });
    expect(await markRead(family, ben, id, second.id)).toEqual({
      lastReadMessageId: second.id,
      unreadCount: 1,
    });
    expect(takeReadEvents(family)).toEqual([]);
    expect(await readingOf(family, ben, id)).toEqual({
      unreadCount: 1,
      lastReadMessageId: second.id,
      firstUnreadMessageId: third.id,
    });

    expect(await markRead(family, ben, id, third.id)).toEqual({
      lastReadMessageId: third.id,
      unreadCount: 0,
    });
    expect(takeReadEvents(family)).toHaveLength(1);
  });

  it("reads a deleted message", async () => {
    const family = await chatFamily();
    const [ann, ben] = both(await madeMembers(family, ["child", "child"]));
    const { id } = await general(family, ann);
    const message = await post(family, ann, id);
    await expectStatus(call(family, ann, calls.deleteMessage(message.id)), 204);

    expect(await markRead(family, ben, id, message.id)).toEqual({
      lastReadMessageId: message.id,
      unreadCount: 0,
    });
  });

  it("answers not-found for a message of another conversation, or none", async () => {
    const family = await chatFamily();
    const [ann, ben] = both(await madeMembers(family, ["child", "child"]));
    const { id } = await general(family, ann);
    const room = await makeRoom(family, ann);
    const elsewhere = await post(family, ann, room.id);
    family.published.splice(0);

    for (const messageId of [elsewhere.id, randomUUID()]) {
      expectProblem(
        await call(family, ben, calls.markRead(id, messageId)),
        404,
        problemTypes.notFound,
      );
    }
    expect(await readPositionsOf(family, ben, id)).toEqual([]);
    expect(family.published).toEqual([]);
  });

  it("answers not-found to whoever isn't in a private room or direct message, a Parent and an admin included", async () => {
    const family = await chatFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const [ann, ben, parent, child] = await madeMembers(family, [
      "child",
      "child",
      "parent",
      "child",
    ]);
    if (ann === undefined || ben === undefined || parent === undefined || child === undefined) {
      throw new Error("Four members were made");
    }
    const room = await makePrivateRoom(family, ann, [ben]);
    const direct = await openDirect(family, ann, ben);
    const inRoom = await post(family, ann, room.id);
    const inDirect = await post(family, ann, direct.id);

    for (const outsider of [admin, parent, child]) {
      for (const [conversationId, messageId] of [
        [room.id, inRoom.id],
        [direct.id, inDirect.id],
      ] as const) {
        expectProblem(
          await call(family, outsider, calls.markRead(conversationId, messageId)),
          404,
          problemTypes.notFound,
        );
        expectProblem(
          await call(family, outsider, calls.listReadPositions(conversationId)),
          404,
          problemTypes.notFound,
        );
      }
      expect(await unreadCountOf(family, outsider)).toBe(0);
    }
    expect(await unreadCountOf(family, ben)).toBe(2);
  });

  it("lets a member with view mark read, in a closed direct message too", async () => {
    const family = await chatFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const [ann, ben, cat] = three(await madeMembers(family, ["child", "child", "child"]));
    const direct = await openDirect(family, ann, ben);
    const message = await post(family, ann, direct.id);
    await setPermission(family, admin, ben, "view");

    expect(await markRead(family, ben, direct.id, message.id)).toEqual({
      lastReadMessageId: message.id,
      unreadCount: 0,
    });

    const closed = await openDirect(family, ann, cat);
    const last = await post(family, ann, closed.id);
    await removeMember(family, admin, ann);
    expect((await conversationAs(family, cat, closed.id)).closed).toBe(true);
    expect(await markRead(family, cat, closed.id, last.id)).toEqual({
      lastReadMessageId: last.id,
      unreadCount: 0,
    });
  });
});

describe("read positions and unread counts", () => {
  it("list the positions of the conversation's members, the author's moved by their own post", async () => {
    const family = await chatFamily();
    const [ann, ben, cat] = three(await madeMembers(family, ["child", "child", "child"]));
    const { id } = await general(family, ann);
    const first = await post(family, ann, id);
    const second = await post(family, ann, id);
    family.clock.advance({ ms: 1000 });
    await markRead(family, ben, id, first.id);
    const benReadAt = family.clock.now().toISOString();
    family.published.splice(0);

    expect(await readPositionsOf(family, cat, id)).toEqual(
      [
        { memberId: ann.member.id, messageId: second.id, readAt: second.createdAt },
        { memberId: ben.member.id, messageId: first.id, readAt: benReadAt },
      ].toSorted((left, right) => left.memberId.localeCompare(right.memberId)),
    );
    // Posting moved the author's position, and told nobody it did.
    const third = await post(family, ben, id);
    expect(takeReadEvents(family)).toEqual([]);
    expect(await readPositionsOf(family, cat, id)).toContainEqual({
      memberId: ben.member.id,
      messageId: third.id,
      readAt: third.createdAt,
    });
  });

  it("show on each conversation, listed or got, and add up over every conversation seen", async () => {
    const family = await chatFamily();
    const [ann, ben, cat] = three(await madeMembers(family, ["child", "child", "child"]));
    const { id } = await general(family, ann);
    const room = await makeRoom(family, ann);
    const secret = await makePrivateRoom(family, ann, [ben]);
    const first = await post(family, ann, id);
    const second = await post(family, ann, id);
    await post(family, ann, room.id);
    const inSecret = await post(family, ann, secret.id);

    expect(await readingOf(family, ben, id)).toEqual({
      unreadCount: 2,
      lastReadMessageId: null,
      firstUnreadMessageId: first.id,
    });
    expect(await readingOf(family, ann, id)).toEqual({
      unreadCount: 0,
      lastReadMessageId: second.id,
      firstUnreadMessageId: null,
    });
    expect(await unreadCountOf(family, ben)).toBe(4);
    expect(await unreadCountOf(family, cat)).toBe(3);
    expect(await unreadCountOf(family, ann)).toBe(0);

    await markRead(family, ben, id, first.id);
    expect(await readingOf(family, ben, id)).toEqual({
      unreadCount: 1,
      lastReadMessageId: first.id,
      firstUnreadMessageId: second.id,
    });
    await markRead(family, ben, secret.id, inSecret.id);
    expect(await unreadCountOf(family, ben)).toBe(2);
    // A deleted message is never unread.
    await expectStatus(call(family, ann, calls.deleteMessage(second.id)), 204);
    expect(await unreadCountOf(family, ben)).toBe(1);
  });

  it("start after a member joined the family, or was added to a private room later", async () => {
    const family = await chatFamily();
    const [ann, ben, cat] = three(await madeMembers(family, ["child", "child", "child"]));
    const { id } = await general(family, ann);
    const secret = await makePrivateRoom(family, ann, [ben]);
    await post(family, ann, id);
    await post(family, ann, secret.id);
    family.clock.advance({ ms: 1000 });
    const dan = await family.makeSignedInMember({ role: "child" });
    await answered(call(family, ann, calls.addMembers(secret.id, [cat.member.id])));
    family.clock.advance({ ms: 1000 });

    // Cat joined the family before the message, but was added to the room after it.
    expect(await readingOf(family, cat, secret.id)).toEqual({
      unreadCount: 0,
      lastReadMessageId: null,
      firstUnreadMessageId: null,
    });
    expect((await readingOf(family, cat, id)).unreadCount).toBe(1);
    expect(await readingOf(family, dan, id)).toEqual({
      unreadCount: 0,
      lastReadMessageId: null,
      firstUnreadMessageId: null,
    });
    expect(await unreadCountOf(family, dan)).toBe(0);
    expect(await unreadCountOf(family, ben)).toBe(2);

    const later = await post(family, ann, secret.id);
    expect(await readingOf(family, cat, secret.id)).toEqual({
      unreadCount: 1,
      lastReadMessageId: null,
      firstUnreadMessageId: later.id,
    });
  });

  it("go with a removed member, telling General's audience", async () => {
    const family = await chatFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const [ann, ben] = both(await madeMembers(family, ["child", "child"]));
    const { id } = await general(family, ann);
    const room = await makeRoom(family, ann);
    const message = await post(family, ann, id);
    await post(family, ann, room.id);
    await markRead(family, ben, id, message.id);
    family.published.splice(0);

    await removeMember(family, admin, ben);

    expect(takeReadEvents(family)).toEqual([
      { event: readPositionChanged(id, ben), options: toModule },
    ]);
    expect((await readPositionsOf(family, ann, id)).map((each) => each.memberId)).toEqual([
      ann.member.id,
    ]);
    expect(
      family.database.sqlite
        .prepare("SELECT count(*) AS n FROM chat_read_positions WHERE member_id = ?")
        .get(ben.member.id),
    ).toEqual({ n: 0 });
  });
});

describe("the read position's event", () => {
  it("reaches a private room's members' sockets, and never a non-member's", async () => {
    const family = await chatFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const [ann, ben] = both(await madeMembers(family, ["child", "child"]));
    const room = await makePrivateRoom(family, ann, [ben]);
    const message = await post(family, ann, room.id);
    const url = await listening(family);
    const member = await connect(url, ann);
    const outsider = await connect(url, admin);
    family.published.splice(0);

    await markRead(family, ben, room.id, message.id);

    expect(takeReadEvents(family)).toEqual([
      { event: readPositionChanged(room.id, ben), options: toMembers(ann, ben) },
    ]);
    expect(await member.drain()).toEqual([
      expect.objectContaining(readPositionChanged(room.id, ben)),
    ]);
    expect(await outsider.drain()).toEqual([]);
  });
});

describe("chat's notifications", () => {
  it("tell everyone but the author of a message in General, with no text, linking to it", async () => {
    const family = await chatFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ann = await family.makeSignedInMember({ role: "child", displayName: "Ann" });
    const [ben, cat] = both(await madeMembers(family, ["parent", "child"]));
    const { id } = await general(family, ann);

    await post(family, ann, id, "Secret plan");

    for (const recipient of [admin, ben, cat]) {
      expect(await notificationsOf(family, recipient)).toEqual([
        expect.objectContaining({
          type: ROOM_MESSAGE,
          moduleKey: CHAT_MODULE_KEY,
          itemId: id,
          params: { context: "general", conversation: "", author: "Ann", count: 1 },
          link: `/chat/${id}`,
          readAt: null,
        }),
      ]);
    }
    expect(await notificationsOf(family, ann)).toEqual([]);
  });

  it("tell only a private room's or direct message's members", async () => {
    const family = await chatFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ann = await family.makeSignedInMember({ role: "child", displayName: "Ann" });
    const [ben, cat] = both(await madeMembers(family, ["parent", "child"]));
    const room = await makePrivateRoom(family, ann, [ben]);
    const direct = await openDirect(family, ann, cat);

    await post(family, ann, room.id);
    await post(family, ann, direct.id);

    expect(await notificationsOf(family, ben)).toEqual([
      expect.objectContaining({
        type: PRIVATE_MESSAGE,
        itemId: room.id,
        params: { context: "room", conversation: "Secret", author: "Ann", count: 1 },
        link: `/chat/${room.id}`,
      }),
    ]);
    expect(await notificationsOf(family, cat)).toEqual([
      expect.objectContaining({
        type: PRIVATE_MESSAGE,
        itemId: direct.id,
        params: { context: "direct", conversation: "", author: "Ann", count: 1 },
      }),
    ]);
    expect(await notificationsOf(family, admin)).toEqual([]);
    expect(await notificationsOf(family, ann)).toEqual([]);
  });

  it("keep one a conversation, counting its unread messages", async () => {
    const family = await chatFamily();
    const [ann, ben] = both(await madeMembers(family, ["child", "child"]));
    const { id } = await general(family, ann);
    const room = await makeRoom(family, ann);

    await post(family, ann, id);
    await post(family, ann, room.id);
    await post(family, ann, id);

    const notifications = await notificationsOf(family, ben);
    expect(notifications.map(({ itemId, params }) => [itemId, params["count"]])).toEqual([
      [id, 2],
      [room.id, 1],
    ]);
  });

  it("give a member mentioned the mention only, which goes with the message deleted", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child", displayName: "Ann" });
    const [ben, cat] = both(await madeMembers(family, ["child", "child"]));
    const { id } = await general(family, ann);

    const mentioning = await post(family, ann, id, `Hi ${mentionToken(ben.member.id)}`);

    expect(await notificationsOf(family, ben)).toEqual([
      expect.objectContaining({
        type: MENTION,
        itemId: mentioning.id,
        params: { context: "general", conversation: "", author: "Ann" },
        link: `/chat/${id}`,
      }),
    ]);
    expect(await chatNotificationsOf(family, cat)).toEqual([unread(ROOM_MESSAGE, id)]);

    await expectStatus(call(family, ann, calls.deleteMessage(mentioning.id)), 204);

    // The mention goes, and so does the message notification of whoever has nothing unread now.
    expect(await chatNotificationsOf(family, ben)).toEqual([]);
    expect(await chatNotificationsOf(family, cat)).toEqual([]);
  });

  it("keep the message notification of a member still with something unread when a message is deleted", async () => {
    const family = await chatFamily();
    const [ann, ben] = both(await madeMembers(family, ["child", "child"]));
    const { id } = await general(family, ann);
    await post(family, ann, id);
    const second = await post(family, ann, id);

    await expectStatus(call(family, ann, calls.deleteMessage(second.id)), 204);

    expect(await chatNotificationsOf(family, ben)).toEqual([unread(ROOM_MESSAGE, id)]);
  });

  it("are marked read as the member reads: a mention once read past, the conversation's once all is", async () => {
    const family = await chatFamily();
    const [ann, ben] = both(await madeMembers(family, ["child", "child"]));
    const { id } = await general(family, ann);
    const mentioning = await post(family, ann, id, `Hi ${mentionToken(ben.member.id)}`);
    const plain = await post(family, ann, id);
    expect(await chatNotificationsOf(family, ben)).toEqual([
      unread(ROOM_MESSAGE, id),
      unread(MENTION, mentioning.id),
    ]);

    await markRead(family, ben, id, mentioning.id);
    expect(await chatNotificationsOf(family, ben)).toEqual([
      unread(ROOM_MESSAGE, id),
      readOne(MENTION, mentioning.id),
    ]);

    await markRead(family, ben, id, plain.id);
    expect(await chatNotificationsOf(family, ben)).toEqual([
      readOne(ROOM_MESSAGE, id),
      readOne(MENTION, mentioning.id),
    ]);
  });

  it("go with the member leaving a private room, and stay for the rest", async () => {
    const family = await chatFamily();
    const [ann, ben, cat] = three(await madeMembers(family, ["child", "child", "child"]));
    const room = await makePrivateRoom(family, ann, [ben, cat]);
    const mentioning = await post(family, ann, room.id, `Hi ${mentionToken(ben.member.id)}`);
    await post(family, ann, room.id);
    expect(await chatNotificationsOf(family, ben)).toEqual([
      unread(PRIVATE_MESSAGE, room.id),
      unread(MENTION, mentioning.id),
    ]);

    await expectStatus(call(family, ben, calls.leaveConversation(room.id)), 204);

    expect(await chatNotificationsOf(family, ben)).toEqual([]);
    expect(await chatNotificationsOf(family, cat)).toEqual([unread(PRIVATE_MESSAGE, room.id)]);
  });

  it("go with the conversation deleted", async () => {
    const family = await chatFamily();
    const [ann, ben, cat] = three(await madeMembers(family, ["child", "child", "child"]));
    const room = await makeRoom(family, ann);
    const mentioning = await post(family, ann, room.id, `Hi ${mentionToken(ben.member.id)}`);
    expect(await chatNotificationsOf(family, ben)).toEqual([unread(MENTION, mentioning.id)]);
    expect(await chatNotificationsOf(family, cat)).toEqual([unread(ROOM_MESSAGE, room.id)]);

    await expectStatus(call(family, ann, calls.deleteConversation(room.id)), 204);

    expect(await chatNotificationsOf(family, ben)).toEqual([]);
    expect(await chatNotificationsOf(family, cat)).toEqual([]);
  });

  it("reach nobody whose permission is none, and show nothing while chat is switched off", async () => {
    const family = await chatFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const [ann, ben, cat] = three(await madeMembers(family, ["child", "child", "child"]));
    const { id } = await general(family, ann);
    await setPermission(family, admin, ben, "none");

    await post(family, ann, id, `Hi ${mentionToken(cat.member.id)}`);
    await post(family, ann, id);

    await setPermission(family, admin, ben, "edit");
    expect(await chatNotificationsOf(family, ben)).toEqual([]);
    expect(await chatNotificationsOf(family, cat)).toHaveLength(2);

    await switchChat(family, admin, false);
    expect(await chatNotificationsOf(family, cat)).toEqual([]);
    expect(await chatNotificationsOf(family, admin)).toEqual([]);
    await switchChat(family, admin, true);
    expect(await chatNotificationsOf(family, cat)).toHaveLength(2);
  });

  it("push to a subscribed device, tagged by the conversation so the next replaces it", async () => {
    const family = await chatFamily();
    const [ann, ben] = both(await madeMembers(family, ["child", "child"]));
    await subscribe(family, ben, "ben-phone");
    const { id } = await general(family, ann);

    await post(family, ann, id, "Secret plan");
    await family.pushSender.sentCount(1);

    const [notification] = await notificationsOf(family, ben);
    expect(family.pushSender.sent).toEqual([
      {
        endpoint: endpointOf("ben-phone"),
        payload: expect.objectContaining({
          v: 1,
          id: notification?.id,
          link: `/chat/${id}`,
          tag: `chat:${id}`,
        }),
        delivery: expect.any(Object),
      },
    ]);
    expect(JSON.stringify(family.pushSender.sent)).not.toContain("Secret plan");
  });
});

function endpointOf(device: string): string {
  return `https://fcm.googleapis.com/fcm/send/${device}`;
}

/** Subscribes the member's device to pushes, as the browser's subscription is sent. */
async function subscribe(
  family: Family,
  member: SignedInTestMember,
  device: string,
): Promise<void> {
  await expectStatus(
    call(family, member, {
      method: "PUT",
      url: webPushRoutes.putPushSubscription.path,
      payload: {
        endpoint: endpointOf(device),
        expirationTime: null,
        keys: {
          p256dh: createECDH("prime256v1").generateKeys().toString("base64url"),
          auth: randomBytes(16).toString("base64url"),
        },
      },
    }),
    204,
  );
}

const CHAT_EVENT_TYPES = chatEvents.map((definition) => definition.type);

/** A live-updates socket subscribed to every chat event, keeping every message it gets. */
class ChatSocket {
  readonly messages: ServerMessage[] = [];
  readonly #socket: WebSocket;
  #waiters: (() => void)[] = [];
  /** How many subscribes are still unanswered among the messages kept. */
  #unanswered = 0;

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
  async drain(): Promise<{ [field: string]: unknown }[]> {
    this.#unanswered += 1;
    this.#socket.send(JSON.stringify({ type: "subscribe", events: CHAT_EVENT_TYPES }));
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
