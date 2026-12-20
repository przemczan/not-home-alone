import type { ChatConversation, Member } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import {
  type ConversationListInput,
  conversationListOf,
  findDirectMessage,
  openableOf,
} from "./conversation-list-model.ts";

const VIEWER = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const CARA = "2d8b6f30-4e5c-4d7e-8f10-2b3c4d5e6f70";
const DAN = "3e9c7041-5f6d-4e8f-9a21-3c4d5e6f7081";

function member(id: string, displayName: string, state: Member["state"] = "active"): Member {
  return {
    id,
    username: displayName.toLowerCase(),
    displayName,
    role: "parent",
    isAdmin: false,
    state,
    colour: "red",
    customColour: null,
    avatarUrl: null,
    birthday: null,
  };
}

function conversation(
  id: string,
  kind: ChatConversation["kind"],
  overrides: Partial<ChatConversation> = {},
): ChatConversation {
  return {
    id,
    kind,
    name: null,
    createdBy: null,
    createdAt: "2026-03-10T10:00:00.000Z",
    lastMessageAt: null,
    lastMessage: null,
    memberIds: [],
    closed: false,
    pinnedCount: 0,
    unreadCount: 0,
    lastReadMessageId: null,
    firstUnreadMessageId: null,
    can: { post: true, rename: false, delete: false, addMembers: false, leave: false },
    ...overrides,
  };
}

const general = conversation("general", "general");
const directBen = conversation("dm-ben", "direct", { memberIds: [VIEWER, BEN] });
const directDan = conversation("dm-dan", "direct", { memberIds: [VIEWER, DAN], closed: true });

const members = [
  member(VIEWER, "Viewer"),
  member(CARA, "Cara"),
  member(BEN, "Ben"),
  member(DAN, "Dan", "removed"),
];

function input(overrides: Partial<ConversationListInput> = {}): ConversationListInput {
  return {
    conversations: [general],
    members,
    viewerId: VIEWER,
    canStart: true,
    query: "",
    roomName: (room) => (room.kind === "general" ? "General" : (room.name ?? "")),
    unknownName: "Someone gone",
    locale: "en",
    ...overrides,
  };
}

describe("finding a direct message", () => {
  it("finds the direct message that has the member", () => {
    expect(findDirectMessage([general, directBen], BEN)).toBe(directBen);
  });

  it("finds nothing when no direct message has the member", () => {
    expect(findDirectMessage([general, directBen], CARA)).toBeUndefined();
  });

  it("ignores rooms that list the member", () => {
    const room = conversation("room", "private-room", { memberIds: [VIEWER, BEN, CARA] });
    expect(findDirectMessage([room], BEN)).toBeUndefined();
    expect(findDirectMessage([room, directBen], BEN)).toBe(directBen);
  });

  it("finds nothing in an empty list", () => {
    expect(findDirectMessage([], BEN)).toBeUndefined();
  });
});

describe("the rooms of the list", () => {
  it("puts General first, then the other rooms by name", () => {
    const zoo = conversation("zoo", "family-room", { name: "Zoo trip" });
    const attic = conversation("attic", "private-room", { name: "attic" });
    const sections = conversationListOf(input({ conversations: [zoo, attic, general] }));
    expect(sections.rooms.map((room) => room.name)).toEqual(["General", "attic", "Zoo trip"]);
    expect(sections.rooms.every((room) => room.kind === "room")).toBe(true);
  });

  it("keeps a room's conversation, so its unread count shows", () => {
    const unread = conversation("general", "general", { unreadCount: 4 });
    const sections = conversationListOf(input({ conversations: [unread] }));
    expect(sections.rooms[0]?.conversation.unreadCount).toBe(4);
    expect(sections.rooms[0]?.key).toBe("general");
  });

  it("leaves direct messages out of the rooms", () => {
    const sections = conversationListOf(input({ conversations: [general, directBen] }));
    expect(sections.rooms.map((room) => room.key)).toEqual(["general"]);
  });
});

describe("the people of the list", () => {
  it("lists the active members but the viewer by name, with their direct message once there is one", () => {
    const sections = conversationListOf(input({ conversations: [general, directBen] }));
    expect(sections.people.map((person) => person.name)).toEqual(["Ben", "Cara"]);
    expect(sections.people[0]?.conversation).toBe(directBen);
    expect(sections.people[1]?.conversation).toBeUndefined();
    expect(sections.people.every((person) => !person.removed)).toBe(true);
  });

  it("carries the direct message's unread count", () => {
    const unread = { ...directBen, unreadCount: 2 };
    const sections = conversationListOf(input({ conversations: [general, unread] }));
    expect(sections.people[0]?.conversation?.unreadCount).toBe(2);
  });

  it("lists only those with a direct message when the member may not start one", () => {
    const sections = conversationListOf(
      input({ conversations: [general, directBen], canStart: false }),
    );
    expect(sections.people.map((person) => person.name)).toEqual(["Ben"]);
  });

  it("lists nobody when a view-only member has no direct message", () => {
    const sections = conversationListOf(input({ canStart: false }));
    expect(sections.people).toEqual([]);
  });

  it("shows a removed member's direct message muted, after the active members", () => {
    const sections = conversationListOf(input({ conversations: [general, directDan, directBen] }));
    expect(sections.people.map((person) => [person.name, person.removed])).toEqual([
      ["Ben", false],
      ["Cara", false],
      ["Dan", true],
    ]);
    const dan = sections.people[2];
    expect(dan?.key).toBe("dm-dan");
    expect(dan?.conversation).toBe(directDan);
    expect(dan?.member?.id).toBe(DAN);
  });

  it("shows a removed member's direct message even when the member may not start one", () => {
    const sections = conversationListOf(
      input({ conversations: [general, directDan], canStart: false }),
    );
    expect(sections.people.map((person) => person.name)).toEqual(["Dan"]);
    expect(sections.people[0]?.removed).toBe(true);
  });

  it("names a direct message with nobody known by the unknown name", () => {
    const ghost = conversation("dm-ghost", "direct", {
      memberIds: [VIEWER, "4fad8152-6a7e-4f90-8b32-4d5e6f708192"],
    });
    const sections = conversationListOf(input({ conversations: [general, ghost] }));
    const entry = sections.people.find((person) => person.key === "dm-ghost");
    expect(entry).toMatchObject({ name: "Someone gone", member: undefined, removed: true });
  });

  it("does not list the viewer", () => {
    const sections = conversationListOf(input());
    expect(sections.people.some((person) => person.member?.id === VIEWER)).toBe(false);
  });
});

describe("searching the list", () => {
  const conversations = [
    general,
    conversation("zoo", "family-room", { name: "Zoo trip" }),
    directBen,
    directDan,
  ];

  it("keeps the entries whose name holds the text, whatever the case", () => {
    const sections = conversationListOf(input({ conversations, query: "ZOO" }));
    expect(sections.rooms.map((room) => room.name)).toEqual(["Zoo trip"]);
    expect(sections.people).toEqual([]);
  });

  it("filters people too", () => {
    const sections = conversationListOf(input({ conversations, query: "an" }));
    expect(sections.people.map((person) => person.name)).toEqual(["Dan"]);
  });

  it("ignores spaces around the text", () => {
    const sections = conversationListOf(input({ conversations, query: "  ben " }));
    expect(sections.people.map((person) => person.name)).toEqual(["Ben"]);
  });

  it("keeps everything for a blank search", () => {
    const sections = conversationListOf(input({ conversations, query: "   " }));
    expect(sections.rooms).toHaveLength(2);
    expect(sections.people).toHaveLength(3);
  });
});

describe("the entries to step through", () => {
  it("lists the rooms, then the people who have a conversation, skipping those without", () => {
    const sections = conversationListOf(input({ conversations: [general, directBen, directDan] }));
    expect(openableOf(sections).map((c) => c.id)).toEqual(["general", "dm-ben", "dm-dan"]);
  });
});
