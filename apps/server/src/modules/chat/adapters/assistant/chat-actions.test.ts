import type { ChatConversation, ChatMessage } from "@nothomealone/contracts";
import { afterEach, beforeEach, expect, it } from "vitest";
import {
  callAction,
  changeAssistantSettings,
  connectAssistant,
  requestAs,
  type ConnectedAssistant,
} from "../../../../../test/support/assistants.ts";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";

const BASE = "/api/v1/chat";

let family: Family;
let parent: SignedInTestMember;
let otherParent: SignedInTestMember;
let assistant: ConnectedAssistant;

beforeEach(async () => {
  family = await makeFamily();
  parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  otherParent = await family.makeSignedInMember({ role: "parent" });
  await changeAssistantSettings(family, parent, { modules: ["chat"] });
  assistant = await connectAssistant(family, parent, { modules: ["chat"] });
});
afterEach(async () => {
  await family.close();
});

async function general(): Promise<ChatConversation> {
  const listed = await requestAs(family, parent, "GET", `${BASE}/conversations`);
  const { conversations } = listed.json<{ conversations: ChatConversation[] }>();
  const found = conversations.find(({ kind }) => kind === "general");
  if (found === undefined) throw new Error("No General listed");
  return found;
}

async function made(
  path: string,
  payload: Readonly<Record<string, unknown>>,
): Promise<ChatConversation> {
  const response = await requestAs(family, otherParent, "POST", `${BASE}/${path}`, payload);
  expect(response.statusCode, response.body).toBeLessThan(300);
  return response.json<ChatConversation>();
}

/** Posts a moment after the message before it, as the other Parent unless told otherwise. */
async function post(
  conversationId: string,
  text: string,
  { by = otherParent, ...extra }: { by?: SignedInTestMember; poll?: unknown } = {},
): Promise<ChatMessage> {
  family.clock.advance({ ms: 1 });
  const url = `${BASE}/conversations/${conversationId}/messages`;
  const response = await requestAs(family, by, "POST", url, { text, ...extra });
  expect(response.statusCode, response.body).toBe(201);
  return response.json<ChatMessage>();
}

function read(id: string) {
  return callAction(family, assistant, "read", { kind: "message", id });
}

// Test members read in Polish, so General has its Polish name.
it("finds and reads messages of General and family rooms, never of a private room or direct message the member is in", async () => {
  const { id: generalId } = await general();
  const room = await made("rooms", { name: "Holidays" });
  const privateRoom = await made("private-rooms", {
    name: "Secret",
    memberIds: [parent.member.id],
  });
  const direct = await made("direct-messages", { memberId: parent.member.id });
  const inGeneral = await post(generalId, `Cake, <@${parent.member.id}>?`);
  const inRoom = await post(room.id, "Cake at the sea", { by: parent });
  const hidden = [
    await post(privateRoom.id, "Cake for Dad"),
    await post(direct.id, "Cake for you"),
    // The member's own words there are out of reach too.
    await post(direct.id, "Cake, thanks", { by: parent }),
  ];
  const deleted = await post(generalId, "Cake is off");
  await requestAs(family, otherParent, "DELETE", `${BASE}/messages/${deleted.id}`);

  expect(await callAction(family, assistant, "find", { words: "cake" })).toEqual({
    items: [
      {
        kind: "message",
        id: inRoom.id,
        title: "Holidays",
        text: "Cake at the sea",
        link: `${family.origin}/chat/${room.id}`,
      },
      {
        kind: "message",
        id: inGeneral.id,
        title: "Ogólny",
        text: `Cake, @${parent.member.displayName}?`,
        link: `${family.origin}/chat/${generalId}`,
        writtenBy: "member",
        writerName: otherParent.member.displayName,
      },
    ],
  });
  const unknown = await read("no-such-message");
  expect(unknown.refused).toContain("no such");
  for (const { id } of [...hidden, deleted]) expect(await read(id)).toEqual(unknown);
});

it("reads a message with the 5 before and the 5 after it, and marks nothing read", async () => {
  const { id } = await general();
  const posted: ChatMessage[] = [];
  for (let index = 0; index < 14; index += 1) posted.push(await post(id, `Bus ${index}`));
  // A deleted neighbour doesn't take the place of one that can be read.
  await requestAs(family, otherParent, "DELETE", `${BASE}/messages/${posted[6]?.id ?? ""}`);
  const { unreadCount } = await general();
  expect(unreadCount).toBe(13);

  const answer = await read(posted[7]?.id ?? "");
  expect(answer).toMatchObject({
    conversation: { name: "Ogólny" },
    link: `${family.origin}/chat/${id}`,
    items: [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12].map((index) => ({ text: `Bus ${index}` })),
  });
  expect((await general()).unreadCount).toBe(unreadCount);
});

it("tells a message's author, time and poll, and which was asked for", async () => {
  const { id } = await general();
  const before = await post(id, "Hungry", { by: parent });
  const poll = await post(id, "Pizza or soup?", {
    poll: { kind: "text", several: false, options: ["Pizza", "Soup"] },
  });
  expect((await read(poll.id))["items"]).toEqual([
    { id: before.id, author: parent.member.id, sentAt: before.createdAt, text: "Hungry" },
    {
      id: poll.id,
      author: otherParent.member.id,
      sentAt: poll.createdAt,
      text: "Pizza or soup?",
      poll: "open",
      askedFor: true,
      writtenBy: "member",
      writerName: otherParent.member.displayName,
    },
  ]);
});
