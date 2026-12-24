import { randomUUID } from "node:crypto";
import {
  CHAT_MODULE_KEY,
  mentionToken,
  notificationsRoutes,
  pollChangedEvent,
  problemTypes,
  type ChatConversation,
  type ChatMessage,
  type ChatPoll,
  type NewChatPoll,
  type Notification,
  type NotificationPage,
  type ProblemType,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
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
  /** Every event the module published, in order. */
  readonly published: Published[];
}

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

/** A family on the real notifications platform, whose chat records what it publishes. */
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

const BASE = "/api/v1/chat";
const QUESTION = "Which film tonight?";
const films: NewChatPoll = { kind: "text", several: false, options: ["Alien", "Up", "Heat"] };

async function call(
  family: Family,
  member: SignedInTestMember,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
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

async function answered<Body>(response: Promise<InjectResponse>, status = 200): Promise<Body> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(status);
  return answer.json<Body>();
}

async function expectDone(response: Promise<InjectResponse>): Promise<void> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(204);
}

function expectProblem(
  response: InjectResponse,
  status: number,
  type: ProblemType,
  reason?: string,
): void {
  expect(response.statusCode, response.body).toBe(status);
  const problem = response.json<{ type: string; reasons?: string[] }>();
  expect(problem.type).toBe(type);
  expect(problem.reasons).toEqual(reason === undefined ? undefined : [reason]);
}

async function general(family: Family, member: SignedInTestMember): Promise<ChatConversation> {
  const { conversations } = await answered<{ conversations: ChatConversation[] }>(
    call(family, member, "GET", `${BASE}/conversations`),
  );
  const found = conversations.find((each) => each.kind === "general");
  if (found === undefined) throw new Error("No General listed");
  return found;
}

async function makePrivateRoom(
  family: Family,
  member: SignedInTestMember,
  others: readonly SignedInTestMember[],
): Promise<ChatConversation> {
  const memberIds = others.map((other) => other.member.id);
  return answered<ChatConversation>(
    call(family, member, "POST", `${BASE}/private-rooms`, { name: "Secret", memberIds }),
    201,
  );
}

/** Posts a poll a second after the last thing, so its message has a moment of its own. */
async function ask(
  family: Family,
  member: SignedInTestMember,
  conversationId: string,
  poll: NewChatPoll = films,
): Promise<{ readonly message: ChatMessage; readonly optionIds: [string, string, string] }> {
  family.clock.advance({ ms: 1000 });
  const message = await answered<ChatMessage>(
    call(family, member, "POST", `${BASE}/conversations/${conversationId}/messages`, {
      text: QUESTION,
      poll,
    }),
    201,
  );
  const [first, second, third] = message.poll?.options.map((option) => option.id) ?? [];
  if (first === undefined || second === undefined || third === undefined) {
    throw new Error("The poll has its three options");
  }
  return { message, optionIds: [first, second, third] };
}

async function vote(
  family: Family,
  member: SignedInTestMember,
  messageId: string,
  optionIds: readonly string[],
): Promise<InjectResponse> {
  family.clock.advance({ ms: 1000 });
  return call(family, member, "PUT", `${BASE}/messages/${messageId}/poll/vote`, { optionIds });
}

async function close(
  family: Family,
  member: SignedInTestMember,
  messageId: string,
): Promise<InjectResponse> {
  return call(family, member, "POST", `${BASE}/messages/${messageId}/poll/close`);
}

async function messageAs(
  family: Family,
  member: SignedInTestMember,
  { id, conversationId }: ChatMessage,
): Promise<ChatMessage> {
  const { messages } = await answered<{ messages: ChatMessage[] }>(
    call(family, member, "GET", `${BASE}/conversations/${conversationId}/messages`),
  );
  const found = messages.find((message) => message.id === id);
  if (found === undefined) throw new Error("The message isn't listed");
  return found;
}

async function pollAs(
  family: Family,
  member: SignedInTestMember,
  message: ChatMessage,
): Promise<ChatPoll> {
  const { poll } = await messageAs(family, member, message);
  if (poll === null) throw new Error("The message has no poll");
  return poll;
}

/** Each option's voters, in the poll's order. */
async function votesAs(
  family: Family,
  member: SignedInTestMember,
  message: ChatMessage,
): Promise<string[][]> {
  return (await pollAs(family, member, message)).options.map((option) => option.memberIds);
}

/** The member's notifications of closed polls. */
async function closedPollNotifications(
  family: Family,
  member: SignedInTestMember,
): Promise<Notification[]> {
  const { notifications } = await answered<NotificationPage>(
    call(family, member, "GET", notificationsRoutes.listNotifications.path),
  );
  return notifications.filter((each) => each.type === "chat.poll-closed");
}

async function setPermission(
  family: Family,
  admin: SignedInTestMember,
  member: SignedInTestMember,
  permission: "view" | "edit",
): Promise<void> {
  await answered(
    call(family, admin, "PUT", `/api/v1/members/${member.member.id}/permissions`, {
      permissions: { [CHAT_MODULE_KEY]: permission },
    }),
  );
}

describe("a poll", () => {
  it("is posted with its options and nobody's vote, and refused beside a mention or a reply", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const { message } = await ask(family, ann, id);

    expect(message.text).toBe(QUESTION);
    expect(message.can.edit).toBe(false);
    expect(message.poll).toEqual({
      kind: "text",
      several: false,
      options: films.options.map((value) => ({
        id: expect.any(String),
        value,
        memberIds: [],
      })),
      closed: null,
      can: { vote: true, close: true },
    });
    expect(await messageAs(family, ann, message)).toEqual(message);

    const url = `${BASE}/conversations/${id}/messages`;
    for (const [body, reason] of [
      [{ text: `Hi ${mentionToken(ann.member.id)}`, poll: films }, "poll-question"],
      [{ poll: films }, "poll-question"],
      [{ text: QUESTION, poll: films, replyToId: message.id }, "poll-alone"],
      [{ text: QUESTION, poll: { ...films, options: ["Up", "up"] } }, "poll-option-twice"],
    ] as const) {
      expectProblem(
        await call(family, ann, "POST", url, body),
        422,
        problemTypes.validationFailed,
        reason,
      );
    }
  });

  it("can't be edited, by its author either", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "parent" });
    const { message } = await ask(family, ann, (await general(family, ann)).id);

    const edit = await call(family, ann, "PATCH", `${BASE}/messages/${message.id}`, { text: "?" });

    expectProblem(edit, 403, problemTypes.forbidden);
    expect((await messageAs(family, ann, message)).text).toBe(QUESTION);
  });
});

describe("voting", () => {
  it("replaces the member's vote, takes it back, and tells the audience only of a change", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const { message, optionIds } = await ask(family, ann, id);
    const [alien, up] = optionIds;
    family.published.splice(0);

    await expectDone(vote(family, ben, message.id, [alien, alien]));
    expect(await votesAs(family, ann, message)).toEqual([[ben.member.id], [], []]);
    await expectDone(vote(family, ben, message.id, [up]));
    expect(await votesAs(family, ann, message)).toEqual([[], [ben.member.id], []]);
    await expectDone(vote(family, ben, message.id, [up]));
    await expectDone(vote(family, ben, message.id, []));
    expect(await votesAs(family, ann, message)).toEqual([[], [], []]);
    await expectDone(vote(family, ben, message.id, []));

    // The vote given, changed and taken back; the two that changed nothing tell nobody.
    const changed: Published = {
      event: { type: pollChangedEvent.type, conversationId: id, messageId: message.id },
      options: { audience: { kind: "module" } },
    };
    expect(family.published).toEqual([changed, changed, changed]);
  });

  it("keeps a member's place on the options they keep, in a poll of several choices", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const { message, optionIds } = await ask(family, ann, (await general(family, ann)).id, {
      ...films,
      several: true,
    });
    const [alien, up, heat] = optionIds;
    await expectDone(vote(family, ann, message.id, [alien, up]));
    await expectDone(vote(family, ben, message.id, [alien, heat]));

    await expectDone(vote(family, ann, message.id, [alien, heat]));

    expect(await votesAs(family, ann, message)).toEqual([
      [ann.member.id, ben.member.id],
      [],
      [ben.member.id, ann.member.id],
    ]);
  });

  it("refuses two in a poll of one choice, another poll's option, and a closed poll", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const { message, optionIds } = await ask(family, ann, id);
    const [alien, up] = optionIds;
    const other = await ask(family, ann, id);
    await expectDone(vote(family, ann, message.id, [alien]));

    expectProblem(
      await vote(family, ann, message.id, [alien, up]),
      422,
      problemTypes.validationFailed,
      "poll-one-choice",
    );
    expectProblem(
      await vote(family, ann, message.id, [other.optionIds[0]]),
      422,
      problemTypes.validationFailed,
      "poll-option-unknown",
    );
    await expectDone(close(family, ann, message.id));
    expectProblem(await vote(family, ann, message.id, [up]), 409, problemTypes.pollClosed);

    expect(await pollAs(family, ann, message)).toMatchObject({
      options: [{ memberIds: [ann.member.id] }, { memberIds: [] }, { memberIds: [] }],
      closed: { by: ann.member.id },
      can: { vote: false, close: false },
    });
  });
});

describe("who reaches a poll", () => {
  it("with view alone, only to see it", async () => {
    const family = await chatFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const { message, optionIds } = await ask(family, admin, (await general(family, admin)).id);
    await setPermission(family, admin, parent, "view");

    expect((await pollAs(family, parent, message)).can).toEqual({ vote: false, close: false });
    expectProblem(
      await vote(family, parent, message.id, [optionIds[0]]),
      403,
      problemTypes.modulePermissionTooLow,
    );
    expectProblem(
      await close(family, parent, message.id),
      403,
      problemTypes.modulePermissionTooLow,
    );
  });

  it("not a Parent outside its private room, nor anyone on a message without one", async () => {
    const family = await chatFamily();
    const parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const room = await makePrivateRoom(family, ann, [ben]);
    const { message, optionIds } = await ask(family, ann, room.id);
    const messagesUrl = `${BASE}/conversations/${room.id}/messages`;
    const plain = await answered<ChatMessage>(
      call(family, ann, "POST", messagesUrl, { text: "Hello" }),
      201,
    );

    for (const response of [
      await call(family, parent, "GET", messagesUrl),
      await vote(family, parent, message.id, [optionIds[0]]),
      await close(family, parent, message.id),
      await vote(family, ann, plain.id, []),
      await close(family, ann, plain.id),
      await close(family, ann, randomUUID()),
    ]) {
      expectProblem(response, 404, problemTypes.notFound);
    }
  });
});

describe("closing a poll", () => {
  it("notifies the others once, never with its question, until its message is deleted", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const { id } = await general(family, ann);
    const { message } = await ask(family, ann, id);
    expectProblem(await close(family, ben, message.id), 403, problemTypes.forbidden);
    family.published.splice(0);

    await expectDone(close(family, parent, message.id));
    await expectDone(close(family, ann, message.id));

    expect(family.published.map((each) => each.event.type)).toEqual([pollChangedEvent.type]);
    expect((await pollAs(family, ann, message)).closed?.by).toBe(parent.member.id);
    expect(await closedPollNotifications(family, parent)).toEqual([]);
    for (const member of [ann, ben]) {
      const notifications = await closedPollNotifications(family, member);
      expect(notifications).toHaveLength(1);
      expect(notifications[0]).toMatchObject({ itemId: message.id, link: `/chat/${id}` });
      expect(JSON.stringify(notifications)).not.toContain(QUESTION);
    }

    await expectDone(call(family, ann, "DELETE", `${BASE}/messages/${message.id}`));

    expect((await messageAs(family, ben, message)).poll).toBeNull();
    expect(await closedPollNotifications(family, ann)).toEqual([]);
    expect(await closedPollNotifications(family, ben)).toEqual([]);
  });

  it("is marked read by reading the conversation again, its message read before", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const { id } = await general(family, ann);
    const { message } = await ask(family, ann, id);
    const read = async (): Promise<void> => {
      await answered(
        call(family, ben, "PUT", `${BASE}/conversations/${id}/read`, { messageId: message.id }),
      );
    };
    await read();
    await expectDone(close(family, ann, message.id));
    expect(await closedPollNotifications(family, ben)).toMatchObject([{ readAt: null }]);
    family.published.splice(0);

    await read();

    expect(await closedPollNotifications(family, ben)).toMatchObject([
      { readAt: expect.any(String) },
    ]);
    // The position didn't move, so nobody hears of it.
    expect(family.published).toEqual([]);
  });

  it("leaves no notification to a member who leaves the private room", async () => {
    const family = await chatFamily();
    const ann = await family.makeSignedInMember({ role: "child" });
    const ben = await family.makeSignedInMember({ role: "child" });
    const cat = await family.makeSignedInMember({ role: "child" });
    const room = await makePrivateRoom(family, ann, [ben, cat]);
    const { message } = await ask(family, ann, room.id);
    await expectDone(close(family, ann, message.id));

    await expectDone(call(family, ben, "DELETE", `${BASE}/conversations/${room.id}/membership`));

    expect(await closedPollNotifications(family, ben)).toEqual([]);
    expect(await closedPollNotifications(family, cat)).toHaveLength(1);
  });
});
