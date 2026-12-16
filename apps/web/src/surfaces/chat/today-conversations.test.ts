import type { ChatConversation } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { unreadConversations } from "./today-conversations.ts";

const conversation = (
  id: string,
  unreadCount: number,
  lastMessageAt: string | null,
): ChatConversation => ({
  id,
  kind: "family-room",
  name: id,
  createdBy: null,
  createdAt: "2026-12-01T10:00:00.000Z",
  lastMessageAt,
  lastMessage: null,
  memberIds: [],
  closed: false,
  pinnedCount: 0,
  unreadCount,
  lastReadMessageId: null,
  firstUnreadMessageId: null,
  can: { post: true, rename: false, delete: false, addMembers: false, leave: false },
});

const ids = (conversations: readonly ChatConversation[]) => conversations.map((entry) => entry.id);

describe("unreadConversations", () => {
  it("keeps the conversations with unread messages, the newest message first, those without one last", () => {
    const result = unreadConversations([
      conversation("none", 1, null),
      conversation("read", 0, "2026-12-12T12:00:00.000Z"),
      conversation("old", 2, "2026-12-10T09:00:00.000Z"),
      conversation("new", 1, "2026-12-12T09:00:00.000Z"),
    ]);

    expect(ids(result.shown)).toEqual(["new", "old", "none"]);
    expect(result.more).toBe(0);
  });

  it("shows at most five and counts the rest", () => {
    const many = Array.from({ length: 8 }, (_, index) =>
      conversation(`c${index}`, 1, `2026-12-1${index}T09:00:00.000Z`),
    );

    const result = unreadConversations(many);

    expect(ids(result.shown)).toEqual(["c7", "c6", "c5", "c4", "c3"]);
    expect(result.more).toBe(3);
  });

  it("takes a limit of its own", () => {
    const result = unreadConversations([conversation("a", 1, null), conversation("b", 1, null)], 1);

    expect(ids(result.shown)).toEqual(["a"]);
    expect(result.more).toBe(1);
  });

  it("has nothing for no conversation with unread messages", () => {
    expect(unreadConversations([conversation("a", 0, null)])).toEqual({ shown: [], more: 0 });
  });
});
