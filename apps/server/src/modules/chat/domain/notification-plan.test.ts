import { describe, expect, it } from "vitest";
import { planMessageNotifications, type MessageNotificationInputs } from "./notification-plan.ts";

const room: MessageNotificationInputs = {
  audience: { kind: "module" },
  authorId: "ann",
  activeMemberIds: ["ann", "bob", "cat", "dan"],
  mentionedIds: [],
  unreadCountOf: () => 1,
};

describe("a new message's notifications", () => {
  it("reach everyone in a room but the author", () => {
    expect(planMessageNotifications(room)).toEqual({
      mentionedIds: [],
      messageGroups: [{ unreadCount: 1, memberIds: ["bob", "cat", "dan"] }],
    });
  });

  it("reach a private conversation's members only", () => {
    const plan = planMessageNotifications({
      ...room,
      audience: { kind: "members", memberIds: ["ann", "cat"] },
    });
    expect(plan.messageGroups).toEqual([{ unreadCount: 1, memberIds: ["cat"] }]);
  });

  it("give a mentioned member the mention instead of the message", () => {
    const plan = planMessageNotifications({ ...room, mentionedIds: ["bob"] });
    expect(plan).toEqual({
      mentionedIds: ["bob"],
      messageGroups: [{ unreadCount: 1, memberIds: ["cat", "dan"] }],
    });
  });

  it("leave removed members out", () => {
    const plan = planMessageNotifications({
      ...room,
      audience: { kind: "members", memberIds: ["ann", "eve", "cat"] },
      mentionedIds: ["eve"],
    });
    expect(plan).toEqual({
      mentionedIds: [],
      messageGroups: [{ unreadCount: 1, memberIds: ["cat"] }],
    });
  });

  it("group recipients by their unread count", () => {
    const counts = new Map([
      ["bob", 2],
      ["cat", 1],
      ["dan", 2],
    ]);
    const plan = planMessageNotifications({
      ...room,
      unreadCountOf: (memberId) => counts.get(memberId) ?? 0,
    });
    expect(plan.messageGroups).toEqual([
      { unreadCount: 2, memberIds: ["bob", "dan"] },
      { unreadCount: 1, memberIds: ["cat"] },
    ]);
  });
});
