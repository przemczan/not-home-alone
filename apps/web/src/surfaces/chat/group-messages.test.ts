import type { ChatMessage } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { GROUP_GAP_MS, groupOf, positionIn } from "./group-messages.ts";

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const CONVERSATION = "2d8b6f30-4e5c-4d7e-8f10-2b3c4d5e6f70";

const MINUTE = 60 * 1000;
const START = Date.parse("2026-03-10T10:00:00.000Z");

function message(id: string, authorId: string, offsetMs: number): ChatMessage {
  return {
    id,
    conversationId: CONVERSATION,
    authorId,
    text: `Message ${id}`,
    files: [],
    link: null,
    createdAt: new Date(START + offsetMs).toISOString(),
    editedAt: null,
    deletedAt: null,
    replyTo: null,
    mentionIds: [],
    reactions: [],
    pinned: null,
    poll: null,
    can: { edit: true, delete: true, reply: true, react: true, pin: true },
  };
}

describe("where a message sits in its group", () => {
  it("is single when the group has one message", () => {
    expect(positionIn(0, 1)).toBe("single");
  });

  it("is first for the first of several", () => {
    expect(positionIn(0, 3)).toBe("first");
  });

  it("is middle for one between the first and the last", () => {
    expect(positionIn(1, 3)).toBe("middle");
  });

  it("is last for the last of several", () => {
    expect(positionIn(2, 3)).toBe("last");
    expect(positionIn(1, 2)).toBe("last");
  });
});

describe("grouping messages", () => {
  it("returns no days for no messages", () => {
    expect(groupOf([], null)).toEqual([]);
  });

  it("puts one author's messages within 5 minutes in one group", () => {
    const days = groupOf(
      [message("a", ANNA, 0), message("b", ANNA, 2 * MINUTE), message("c", ANNA, 4 * MINUTE)],
      null,
    );
    expect(days).toHaveLength(1);
    expect(days[0]?.blocks).toHaveLength(1);
    const block = days[0]?.blocks[0];
    expect(block).toMatchObject({ kind: "group", key: "a", authorId: ANNA });
    expect(block?.kind === "group" ? block.messages.map((m) => m.id) : []).toEqual(["a", "b", "c"]);
  });

  it("still groups messages exactly 5 minutes apart", () => {
    const days = groupOf([message("a", ANNA, 0), message("b", ANNA, GROUP_GAP_MS)], null);
    expect(days[0]?.blocks).toHaveLength(1);
  });

  it("starts a new group more than 5 minutes after the previous message", () => {
    const days = groupOf([message("a", ANNA, 0), message("b", ANNA, GROUP_GAP_MS + 1)], null);
    expect(days[0]?.blocks.map((block) => (block.kind === "group" ? block.key : ""))).toEqual([
      "a",
      "b",
    ]);
  });

  it("measures the gap from the previous message, not from the group's first", () => {
    const days = groupOf(
      [message("a", ANNA, 0), message("b", ANNA, 4 * MINUTE), message("c", ANNA, 8 * MINUTE)],
      null,
    );
    expect(days[0]?.blocks).toHaveLength(1);
  });

  it("starts a new group for another author", () => {
    const days = groupOf(
      [message("a", ANNA, 0), message("b", BEN, MINUTE), message("c", ANNA, 2 * MINUTE)],
      null,
    );
    const blocks = days[0]?.blocks ?? [];
    expect(blocks.map((block) => (block.kind === "group" ? block.authorId : ""))).toEqual([
      ANNA,
      BEN,
      ANNA,
    ]);
  });

  it("starts a new day, and so a new group, when the day changes", () => {
    const days = groupOf(
      [
        message("a", ANNA, 0),
        message("b", ANNA, 24 * 60 * MINUTE),
        message("c", ANNA, 24 * 60 * MINUTE + MINUTE),
      ],
      null,
    );
    expect(days).toHaveLength(2);
    expect(days[0]?.key).not.toBe(days[1]?.key);
    expect(days[0]?.blocks).toHaveLength(1);
    expect(days[1]?.blocks).toHaveLength(1);
    const second = days[1]?.blocks[0];
    expect(second?.kind === "group" ? second.messages.map((m) => m.id) : []).toEqual(["b", "c"]);
  });

  it("names a day by its first message's time", () => {
    const days = groupOf([message("a", ANNA, 0), message("b", ANNA, MINUTE)], null);
    expect(days[0]?.at.getTime()).toBe(START);
    expect(days[0]?.key).toBe(new Date(START).toDateString());
  });

  it("puts the New messages rule above the first unread message and breaks the group there", () => {
    const days = groupOf(
      [message("a", ANNA, 0), message("b", ANNA, MINUTE), message("c", ANNA, 2 * MINUTE)],
      "b",
    );
    const blocks = days[0]?.blocks ?? [];
    expect(blocks.map((block) => block.kind)).toEqual(["group", "new-messages", "group"]);
    expect(blocks[2]).toMatchObject({ kind: "group", key: "b" });
    const rest = blocks[2];
    expect(rest?.kind === "group" ? rest.messages.map((m) => m.id) : []).toEqual(["b", "c"]);
  });

  it("puts the rule first when the first message is the unread one", () => {
    const days = groupOf([message("a", ANNA, 0)], "a");
    expect(days[0]?.blocks.map((block) => block.kind)).toEqual(["new-messages", "group"]);
  });

  it("shows no rule when the unread message isn't in the list or is null", () => {
    const messages = [message("a", ANNA, 0)];
    expect(groupOf(messages, "missing")[0]?.blocks.map((block) => block.kind)).toEqual(["group"]);
    expect(groupOf(messages, null)[0]?.blocks.map((block) => block.kind)).toEqual(["group"]);
    expect(groupOf(messages, undefined)[0]?.blocks.map((block) => block.kind)).toEqual(["group"]);
  });

  it("groups a deleted message like any other", () => {
    const deleted: ChatMessage = {
      ...message("b", ANNA, MINUTE),
      text: "",
      deletedAt: new Date(START + 2 * MINUTE).toISOString(),
    };
    const days = groupOf([message("a", ANNA, 0), deleted], null);
    expect(days[0]?.blocks).toHaveLength(1);
  });
});
