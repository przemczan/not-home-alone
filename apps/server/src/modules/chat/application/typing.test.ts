import { describe, expect, it } from "vitest";
import { FakeClock } from "../../../test-support/fake-clock.ts";
import type { Conversation } from "../domain/conversation.ts";
import { ConversationClosed, ConversationNotFound } from "../domain/errors.ts";
import type { Actor } from "./actor.ts";
import { SendTyping, TYPING_REPEAT_MS } from "./typing.ts";

const FAMILY = "family";
const ANN = "ann";
const BEN = "ben";
const REMOVED = "removed";

function conversation(id: string, kind: Conversation["kind"], memberIds: string[]): Conversation {
  return {
    id,
    familyId: FAMILY,
    kind,
    name: kind === "direct" ? null : "Room",
    createdBy: ANN,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    lastMessageAt: null,
    lastMessage: null,
    memberIds,
    pinnedCount: 0,
  };
}

const conversations = [
  conversation("room", "family-room", []),
  conversation("other-room", "family-room", []),
  conversation("secret", "private-room", [BEN]),
  conversation("closed", "direct", [ANN, REMOVED]),
];

function actor(memberId: string): Actor {
  return { familyId: FAMILY, memberId, role: "child", isAdmin: false, permission: "edit" };
}

function typingIn() {
  const clock = new FakeClock();
  const told: [conversationId: string, memberId: string][] = [];
  const typing = new SendTyping({
    chats: { find: (_familyId, id) => conversations.find((each) => each.id === id) },
    members: {
      find: (memberId) =>
        memberId === REMOVED
          ? undefined
          : { memberId, displayName: memberId, joinedAt: new Date(0) },
    },
    changes: { typing: (typedIn, memberId) => told.push([typedIn.id, memberId]) },
    clock,
  });
  return { clock, told, typing };
}

describe("SendTyping", () => {
  it("tells a member's typing once each 2 seconds a conversation", () => {
    const { clock, told, typing } = typingIn();

    typing.execute(actor(ANN), "room");
    clock.advance({ ms: TYPING_REPEAT_MS - 1 });
    typing.execute(actor(ANN), "room");
    expect(told).toEqual([["room", ANN]]);

    clock.advance({ ms: 1 });
    typing.execute(actor(ANN), "room");
    expect(told).toEqual([
      ["room", ANN],
      ["room", ANN],
    ]);
  });

  it("tells another member, or another conversation, at once", () => {
    const { told, typing } = typingIn();
    typing.execute(actor(ANN), "room");
    typing.execute(actor(BEN), "room");
    typing.execute(actor(ANN), "other-room");
    expect(told).toEqual([
      ["room", ANN],
      ["room", BEN],
      ["other-room", ANN],
    ]);
  });

  it("forgets each member's typing once it is 2 seconds old", () => {
    const { clock, typing } = typingIn();
    typing.execute(actor(ANN), "room");
    clock.advance({ ms: 1000 });
    typing.execute(actor(BEN), "room");
    expect(typing.remembered).toBe(2);

    clock.advance({ ms: 1000 });
    typing.execute(actor(BEN), "other-room");
    // Ann's is 2 seconds old and goes; Ben's in the room stays a second more.
    expect(typing.remembered).toBe(2);

    clock.advance({ ms: TYPING_REPEAT_MS });
    typing.execute(actor(ANN), "other-room");
    expect(typing.remembered).toBe(1);
  });

  it("refuses a conversation the member doesn't see, and a closed one, telling nobody", () => {
    const { told, typing } = typingIn();
    expect(() => typing.execute(actor(ANN), "secret")).toThrow(ConversationNotFound);
    expect(() => typing.execute(actor(ANN), "nowhere")).toThrow(ConversationNotFound);
    expect(() => typing.execute(actor(ANN), "closed")).toThrow(ConversationClosed);
    expect(told).toEqual([]);
    expect(typing.remembered).toBe(0);
  });
});
