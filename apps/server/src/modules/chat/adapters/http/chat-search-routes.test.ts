import {
  chatRoutes,
  problemTypes,
  SEARCH_PAGE_SIZE,
  type ChatConversation,
  type ChatMessage,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { modules } from "../../../../modules.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

const BASE = "/api/v1/chat";

async function chatFamily(): Promise<Family> {
  const family = await makeFamily({ modules });
  families.push(family);
  return family;
}

async function call(
  family: Family,
  member: SignedInTestMember,
  method: "GET" | "POST" | "DELETE",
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

async function general(family: Family, member: SignedInTestMember): Promise<string> {
  const response = await call(family, member, "GET", `${BASE}/conversations`);
  const { conversations } = response.json<{ conversations: ChatConversation[] }>();
  const found = conversations.find((each) => each.kind === "general");
  if (found === undefined) throw new Error("No General listed");
  return found.id;
}

/** Posts the text a moment after the message before it. */
async function post(
  family: Family,
  member: SignedInTestMember,
  conversationId: string,
  text: string,
): Promise<ChatMessage> {
  family.clock.advance({ ms: 1 });
  const response = await call(
    family,
    member,
    "POST",
    `${BASE}/conversations/${conversationId}/messages`,
    { text },
  );
  expect(response.statusCode, response.body).toBe(201);
  return response.json<ChatMessage>();
}

async function search(
  family: Family,
  member: SignedInTestMember,
  query: string,
  extra: Readonly<Record<string, string>> = {},
) {
  const parameters = new URLSearchParams({ query, ...extra });
  const response = await call(
    family,
    member,
    "GET",
    `${BASE}/messages/search?${parameters.toString()}`,
  );
  expect(response.statusCode, response.body).toBe(200);
  return chatRoutes.searchMessages.responses[200].parse(response.json());
}

describe("searching messages", () => {
  it("finds words by their start, without case or Polish accents, but not a deleted message or a mention's id", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const id = await general(family, ann);
    const found = await post(family, ann, id, `Jedziemy do Łodzi, <@${ann.member.id}>!`);
    const deleted = await post(family, ann, id, "Łódź znowu");
    await call(family, ann, "DELETE", `${BASE}/messages/${deleted.id}`);

    const page = await search(family, ann, "LODZ jedz");
    expect(page.messages.map((message) => message.id)).toEqual([found.id]);
    expect(page.total).toBe(1);

    const nothing = { messages: [], total: 0, nextCursor: null };
    for (const query of ["odzi", ann.member.id.slice(0, 8), "🎉"]) {
      expect(await search(family, ann, query), query).toEqual(nothing);
    }
  });

  it("searches every conversation the member sees, or one, and never another's private room or direct message", async () => {
    const family = await chatFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const generalId = await general(family, ann);
    const room = await call(family, ann, "POST", `${BASE}/private-rooms`, {
      name: "Secret",
      memberIds: [ben.member.id],
    });
    const direct = await call(family, ann, "POST", `${BASE}/direct-messages`, {
      memberId: ben.member.id,
    });
    const inGeneral = await post(family, ann, generalId, "Cake for all");
    const inRoom = await post(family, ann, room.json<ChatConversation>().id, "Cake for Dad");
    const inDirect = await post(family, ann, direct.json<ChatConversation>().id, "Cake for you");

    const idsFor = async (member: SignedInTestMember, extra = {}): Promise<string[]> =>
      (await search(family, member, "cake", extra)).messages.map((message) => message.id);
    expect(await idsFor(ben)).toEqual([inDirect.id, inRoom.id, inGeneral.id]);
    expect(await idsFor(ben, { conversationId: inRoom.conversationId })).toEqual([inRoom.id]);
    expect(await idsFor(admin)).toEqual([inGeneral.id]);
    expect((await search(family, admin, "cake")).total).toBe(1);
  });

  it("pages the messages found newest first, each page with the total", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const id = await general(family, ann);
    const texts = Array.from({ length: SEARCH_PAGE_SIZE + 1 }, (_, index) => `Bus ${index}`);
    for (const text of texts) await post(family, ann, id, text);

    const first = await search(family, ann, "bus");
    const second = await search(family, ann, "bus", { cursor: first.nextCursor ?? "" });

    expect(first.messages).toHaveLength(SEARCH_PAGE_SIZE);
    expect([...first.messages, ...second.messages].map((message) => message.text)).toEqual(
      texts.toReversed(),
    );
    expect([first.total, second.total]).toEqual([texts.length, texts.length]);
    expect(second.nextCursor).toBeNull();

    const refused = await call(
      family,
      ann,
      "GET",
      `${BASE}/messages/search?query=bus&cursor=not-a-cursor`,
    );
    expect(refused.statusCode).toBe(422);
    expect(refused.json<{ type: string }>().type).toBe(problemTypes.validationFailed);
  });
});
