import {
  CHAT_MODULE_KEY,
  chatConversationSchema,
  chatMessageSchema,
  chatRoutes,
  NOTES_MODULE_KEY,
  noteSchema,
  notificationsRoutes,
  problemMediaType,
  problemTypes,
  type ChatConversation,
  type ChatMessage,
  type ChatPin,
  type Notification,
  type ResolvedLink,
  type StoredLink,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../../modules.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";
import { NEW_FILES_BODY_KEY } from "../notifications/platform-chat-notifications.ts";
import { LINK_NOT_AVAILABLE_REASON } from "./problems.ts";

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

const BASE = "/api/v1/chat";

type Method = "GET" | "POST" | "PATCH" | "DELETE" | "PUT";

interface PostBody {
  readonly text?: string;
  readonly replyToId?: string;
  readonly link?: StoredLink;
}

/** A family on the instance's modules: an admin, Ann who writes notes, and Ben and Cat. */
async function linkFamily() {
  const family = await makeFamily({ modules: instanceModules });
  families.push(family);
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  const ann = await family.makeSignedInMember({ role: "child", displayName: "Ann" });
  const ben = await family.makeSignedInMember({ role: "parent", displayName: "Ben" });
  const cat = await family.makeSignedInMember({ role: "child", displayName: "Cat" });
  return { family, admin, ann, ben, cat };
}

async function call(
  family: Family,
  member: SignedInTestMember,
  method: Method,
  url: string,
  payload?: object,
): Promise<InjectResponse> {
  return family.app.inject({
    method,
    url,
    headers: { ...apiHeaders, cookie: member.cookie },
    ...(payload === undefined ? {} : { payload }),
  });
}

async function answered(response: Promise<InjectResponse>, status = 200): Promise<unknown> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(status);
  return answer.body === "" ? undefined : answer.json();
}

/** The problem a refused call answers, once its status and type are checked. */
function refusal(response: InjectResponse, status: number): { reasons?: string[] } {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  const problem = response.json<{ type: string; reasons?: string[] }>();
  expect(problem.type).toBe(problemTypes.validationFailed);
  return problem;
}

/** The same link in each place a message's link shows. */
function everywhere(link: ResolvedLink) {
  return { message: link, quote: link, pin: [link], lastMessage: link, conversation: link };
}

async function conversationsOf(
  family: Family,
  member: SignedInTestMember,
): Promise<ChatConversation[]> {
  return chatRoutes.listConversations.responses[200].parse(
    await answered(call(family, member, "GET", `${BASE}/conversations`)),
  ).conversations;
}

async function general(family: Family, member: SignedInTestMember): Promise<ChatConversation> {
  const found = (await conversationsOf(family, member)).find((each) => each.kind === "general");
  if (found === undefined) throw new Error("No General listed");
  return found;
}

async function postWith(
  family: Family,
  member: SignedInTestMember,
  conversationId: string,
  body: PostBody,
): Promise<InjectResponse> {
  return call(family, member, "POST", `${BASE}/conversations/${conversationId}/messages`, body);
}

async function posted(
  family: Family,
  member: SignedInTestMember,
  conversationId: string,
  body: PostBody,
): Promise<ChatMessage> {
  return chatMessageSchema.parse(
    await answered(postWith(family, member, conversationId, body), 201),
  );
}

async function messagesOf(
  family: Family,
  member: SignedInTestMember,
  conversationId: string,
): Promise<ChatMessage[]> {
  return chatRoutes.listMessages.responses[200].parse(
    await answered(call(family, member, "GET", `${BASE}/conversations/${conversationId}/messages`)),
  ).messages;
}

async function pinsOf(
  family: Family,
  member: SignedInTestMember,
  conversationId: string,
): Promise<ChatPin[]> {
  return chatRoutes.listPins.responses[200].parse(
    await answered(call(family, member, "GET", `${BASE}/conversations/${conversationId}/pins`)),
  ).pins;
}

/** The message as the member reads it in the conversation's list. */
async function messageAs(
  family: Family,
  member: SignedInTestMember,
  conversationId: string,
  messageId: string,
): Promise<ChatMessage> {
  const found = (await messagesOf(family, member, conversationId)).find(
    (message) => message.id === messageId,
  );
  if (found === undefined) throw new Error(`Message ${messageId} not listed`);
  return found;
}

async function linkAs(
  family: Family,
  member: SignedInTestMember,
  conversationId: string,
  messageId: string,
): Promise<ResolvedLink | null> {
  return (await messageAs(family, member, conversationId, messageId)).link;
}

async function makeNote(
  family: Family,
  member: SignedInTestMember,
  title: string,
  shared: boolean,
): Promise<string> {
  const made = noteSchema.parse(
    await answered(call(family, member, "POST", "/api/v1/notes/notes", { title, text: "" }), 201),
  );
  if (shared) {
    await answered(call(family, member, "PUT", `/api/v1/notes/notes/${made.id}/shared`));
  }
  return made.id;
}

async function notesSwitchedTo(family: Family, admin: SignedInTestMember, on: boolean) {
  const response = await call(family, admin, "PUT", `/api/v1/modules/${NOTES_MODULE_KEY}/switch`, {
    on,
  });
  expect(response.statusCode, response.body).toBeLessThan(300);
}

async function setNotesPermission(
  family: Family,
  admin: SignedInTestMember,
  member: SignedInTestMember,
  permission: "none" | "view" | "edit",
) {
  await answered(
    call(family, admin, "PUT", `/api/v1/members/${member.member.id}/permissions`, {
      permissions: { [NOTES_MODULE_KEY]: permission },
    }),
  );
}

async function notificationsOf(
  family: Family,
  member: SignedInTestMember,
): Promise<Notification[]> {
  return notificationsRoutes.listNotifications.responses[200].parse(
    await answered(call(family, member, "GET", notificationsRoutes.listNotifications.path)),
  ).notifications;
}

const noteLink = (itemId: string): StoredLink => ({ module: NOTES_MODULE_KEY, itemId });

const available = (itemId: string, title: string): ResolvedLink => ({
  state: "available",
  module: NOTES_MODULE_KEY,
  itemId,
  title,
  path: `/notes/${itemId}`,
});

const notAvailable: ResolvedLink = { state: "not-available", module: NOTES_MODULE_KEY };
const switchedOff: ResolvedLink = { state: "switched-off", module: NOTES_MODULE_KEY };

describe("a message's link", () => {
  it("posts a link to a shared note with no text, its author seeing the note's title and path", async () => {
    const { family, ann, ben } = await linkFamily();
    const { id } = await general(family, ann);
    const noteId = await makeNote(family, ann, "Holiday plans", true);

    const message = await posted(family, ann, id, { link: noteLink(noteId) });

    expect(message.text).toBe("");
    expect(message.files).toEqual([]);
    expect(message.link).toEqual(available(noteId, "Holiday plans"));
    expect(await linkAs(family, ann, id, message.id)).toEqual(available(noteId, "Holiday plans"));
    expect(await linkAs(family, ben, id, message.id)).toEqual(available(noteId, "Holiday plans"));
    // A link beside text keeps both.
    const withText = await posted(family, ann, id, { text: "Look", link: noteLink(noteId) });
    expect([withText.text, withText.link]).toEqual(["Look", available(noteId, "Holiday plans")]);
  });

  it("resolves for each reader: not-available to a member with none on notes", async () => {
    const { family, admin, ann, ben, cat } = await linkFamily();
    const { id } = await general(family, ann);
    const noteId = await makeNote(family, ann, "Shared", true);
    const message = await posted(family, ann, id, { link: noteLink(noteId) });

    await setNotesPermission(family, admin, ben, "none");

    expect(await linkAs(family, ben, id, message.id)).toEqual(notAvailable);
    expect(await linkAs(family, cat, id, message.id)).toEqual(available(noteId, "Shared"));
  });

  it("answers not-available once the note is made private again, to every reader", async () => {
    const { family, ann, ben } = await linkFamily();
    const { id } = await general(family, ann);
    const noteId = await makeNote(family, ann, "Shared", true);
    const message = await posted(family, ann, id, { link: noteLink(noteId) });

    await answered(call(family, ann, "DELETE", `/api/v1/notes/notes/${noteId}/shared`));

    expect(await linkAs(family, ben, id, message.id)).toEqual(notAvailable);
    expect(await linkAs(family, ann, id, message.id)).toEqual(notAvailable);
  });

  it("answers not-available once the note is deleted", async () => {
    const { family, ann, ben } = await linkFamily();
    const { id } = await general(family, ann);
    const noteId = await makeNote(family, ann, "Gone", true);
    const message = await posted(family, ann, id, { link: noteLink(noteId) });

    await answered(call(family, ann, "DELETE", `/api/v1/notes/notes/${noteId}`), 204);

    expect(await linkAs(family, ben, id, message.id)).toEqual(notAvailable);
    expect(await linkAs(family, ann, id, message.id)).toEqual(notAvailable);
  });

  it("answers switched-off in messages, pins, a reply's quote and the last message while notes are off, and available once back on", async () => {
    const { family, admin, ann, ben } = await linkFamily();
    const room = chatConversationSchema.parse(
      await answered(call(family, ann, "POST", `${BASE}/rooms`, { name: "Holidays" }), 201),
    );
    const noteId = await makeNote(family, ann, "Holiday plans", true);
    const message = await posted(family, ann, room.id, { link: noteLink(noteId) });
    await answered(call(family, ben, "PUT", `${BASE}/messages/${message.id}/pin`), 204);
    family.clock.advance({ ms: 1000 });
    const reply = await posted(family, ben, room.id, { text: "Nice", replyToId: message.id });
    expect(reply.replyTo?.link).toEqual(available(noteId, "Holiday plans"));
    family.clock.advance({ ms: 1000 });
    const last = await posted(family, ann, room.id, { link: noteLink(noteId) });

    const linksSeenBy = async (member: SignedInTestMember) => {
      const messages = await messagesOf(family, member, room.id);
      const conversation = (await conversationsOf(family, member)).find(
        (each) => each.id === room.id,
      );
      return {
        message: messages.find((each) => each.id === message.id)?.link,
        quote: messages.find((each) => each.id === reply.id)?.replyTo?.link,
        pin: (await pinsOf(family, member, room.id)).map((pin) => pin.message.link),
        lastMessage: conversation?.lastMessage?.link,
        conversation: chatConversationSchema.parse(
          await answered(call(family, member, "GET", `${BASE}/conversations/${room.id}`)),
        ).lastMessage?.link,
      };
    };
    expect(last.id).not.toBe(message.id);

    await notesSwitchedTo(family, admin, false);
    for (const member of [ann, ben]) {
      expect(await linksSeenBy(member)).toEqual(everywhere(switchedOff));
    }

    await notesSwitchedTo(family, admin, true);
    for (const member of [ann, ben]) {
      expect(await linksSeenBy(member)).toEqual(everywhere(available(noteId, "Holiday plans")));
    }
  });

  it("refuses a link the sender can't open with link-not-available, posting nothing", async () => {
    const { family, admin, ann, ben } = await linkFamily();
    const { id } = await general(family, ann);
    const shared = await makeNote(family, ann, "Shared", true);
    const annsPrivate = await makeNote(family, ann, "Mine", false);
    const before = await messagesOf(family, ann, id);

    const refusedFor = async (member: SignedInTestMember, link: StoredLink) => {
      const problem = refusal(await postWith(family, member, id, { text: "See", link }), 422);
      expect(problem.reasons).toEqual([LINK_NOT_AVAILABLE_REASON]);
    };

    await refusedFor(ann, { module: "nope", itemId: shared });
    await refusedFor(ann, { module: CHAT_MODULE_KEY, itemId: id });
    await refusedFor(ann, noteLink("no-such-note"));
    await refusedFor(ben, noteLink(annsPrivate));
    // A private note is no link target for its owner either.
    await refusedFor(ann, noteLink(annsPrivate));

    await setNotesPermission(family, admin, ben, "none");
    await refusedFor(ben, noteLink(shared));

    await notesSwitchedTo(family, admin, false);
    await refusedFor(ann, noteLink(shared));

    expect(await messagesOf(family, ann, id)).toEqual(before);
    expect((await conversationsOf(family, ann)).find((each) => each.id === id)?.lastMessage).toBe(
      null,
    );
  });

  it("keeps the link through an edit, which may clear a link message's text but never send a link", async () => {
    const { family, ann, ben } = await linkFamily();
    const { id } = await general(family, ann);
    const noteId = await makeNote(family, ann, "Shared", true);
    const other = await makeNote(family, ann, "Other", true);
    const message = await posted(family, ann, id, { text: "See", link: noteLink(noteId) });

    refusal(
      await call(family, ann, "PATCH", `${BASE}/messages/${message.id}`, {
        text: "Changed",
        link: noteLink(other),
      }),
      400,
    );
    expect(await messageAs(family, ann, id, message.id)).toEqual(message);

    const edited = chatMessageSchema.parse(
      await answered(call(family, ann, "PATCH", `${BASE}/messages/${message.id}`, { text: "" })),
    );
    expect(edited.text).toBe("");
    expect(edited.editedAt).not.toBeNull();
    expect(edited.link).toEqual(available(noteId, "Shared"));
    expect(await linkAs(family, ben, id, message.id)).toEqual(available(noteId, "Shared"));
  });

  it("goes with a deleted message, which answers a null link", async () => {
    const { family, ann, ben } = await linkFamily();
    const { id } = await general(family, ann);
    const noteId = await makeNote(family, ann, "Shared", true);
    const message = await posted(family, ann, id, { link: noteLink(noteId) });
    family.clock.advance({ ms: 1000 });
    const reply = await posted(family, ben, id, { text: "Nice", replyToId: message.id });

    await answered(call(family, ann, "DELETE", `${BASE}/messages/${message.id}`), 204);

    for (const member of [ann, ben]) {
      const messages = await messagesOf(family, member, id);
      const deleted = messages.find((each) => each.id === message.id);
      expect(deleted?.deletedAt).not.toBeNull();
      expect(deleted?.link).toBeNull();
      expect(messages.find((each) => each.id === reply.id)?.replyTo).toMatchObject({
        deleted: true,
        link: null,
      });
    }
  });

  it("notifies of a link-only message as of any message, with no note title", async () => {
    const { family, ann, ben } = await linkFamily();
    const { id } = await general(family, ann);
    const room = chatConversationSchema.parse(
      await answered(call(family, ann, "POST", `${BASE}/rooms`, { name: "Holidays" }), 201),
    );
    const noteId = await makeNote(family, ann, "Secret holiday plans", true);
    family.clock.advance({ ms: 1000 });

    await posted(family, ann, id, { link: noteLink(noteId) });
    await posted(family, ann, room.id, { text: "Hello" });

    const notifications = await notificationsOf(family, ben);
    const ofLink = notifications.find((each) => each.itemId === id);
    const ofText = notifications.find((each) => each.itemId === room.id);
    expect(ofLink).toMatchObject({
      type: "chat.room-message",
      moduleKey: CHAT_MODULE_KEY,
      params: { context: "general", conversation: "", author: "Ann", count: 1 },
      link: `/chat/${id}`,
    });
    expect(ofLink?.bodyKey).toBe(ofText?.bodyKey);
    expect(ofLink?.bodyKey).not.toBe(NEW_FILES_BODY_KEY);
    expect(JSON.stringify(ofLink)).not.toContain("Secret holiday plans");
  });
});
