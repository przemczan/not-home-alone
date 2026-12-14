import { describe, expect, it } from "vitest";
import type { ConversationKind } from "./conversation.ts";
import { mentionIdsOf } from "./mentions.ts";

const AUTHOR = "author";
const IN_ROOM = "in-room";
const OUTSIDE = "outside";
const REMOVED = "removed";
const UNKNOWN = "unknown";
const ACTIVE = new Set([AUTHOR, IN_ROOM, OUTSIDE]);

function mentioned(kind: ConversationKind, mentionedIds: readonly string[]): string[] {
  const familyWide = kind === "general" || kind === "family-room";
  return mentionIdsOf(mentionedIds, {
    authorId: AUTHOR,
    conversation: { kind, memberIds: familyWide ? [] : [AUTHOR, IN_ROOM, REMOVED] },
    isActiveMember: (memberId) => ACTIVE.has(memberId),
  });
}

const everyone = [AUTHOR, IN_ROOM, OUTSIDE, REMOVED, UNKNOWN];

describe("the members a message mentions", () => {
  it.each<ConversationKind>(["general", "family-room"])(
    "in a %s are any active member but its author",
    (kind) => {
      expect(mentioned(kind, everyone)).toEqual([IN_ROOM, OUTSIDE]);
    },
  );

  it.each<ConversationKind>(["private-room", "direct"])(
    "in a %s are only its active members but its author",
    (kind) => {
      expect(mentioned(kind, everyone)).toEqual([IN_ROOM]);
    },
  );

  it("keep the order the text first mentions them in", () => {
    expect(mentioned("general", [OUTSIDE, IN_ROOM])).toEqual([OUTSIDE, IN_ROOM]);
  });

  it("are none when the text mentions nobody, or only its author", () => {
    expect(mentioned("general", [])).toEqual([]);
    expect(mentioned("direct", [AUTHOR])).toEqual([]);
  });
});
