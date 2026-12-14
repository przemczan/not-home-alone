import { describe, expect, it } from "vitest";
import { isAfter, movesForward, unreadStartOf, type ReadPosition } from "./read-position.ts";

const at = (milliseconds: number) => new Date(milliseconds);

const position: ReadPosition = {
  familyId: "family",
  conversationId: "conversation",
  memberId: "ann",
  messageId: "m",
  messageCreatedAt: at(1_000),
  updatedAt: at(2_000),
};

describe("a read position", () => {
  it("moves to any message while there is none", () => {
    expect(movesForward(undefined, { id: "a", createdAt: at(0) })).toBe(true);
  });

  it("moves only forward", () => {
    expect(movesForward(position, { id: "z", createdAt: at(1_001) })).toBe(true);
    expect(movesForward(position, { id: "a", createdAt: at(999) })).toBe(false);
    expect(movesForward(position, { id: "m", createdAt: at(1_000) })).toBe(false);
  });

  it("orders messages of the same millisecond by id", () => {
    expect(movesForward(position, { id: "n", createdAt: at(1_000) })).toBe(true);
    expect(movesForward(position, { id: "l", createdAt: at(1_000) })).toBe(false);
    expect(isAfter({ id: "b", createdAt: at(5) }, { id: "a", createdAt: at(5) })).toBe(true);
  });
});

describe("where unread messages start", () => {
  it("is after the member's position when they have one", () => {
    expect(unreadStartOf({ position, joinedAt: at(5_000), addedAt: at(6_000) })).toEqual({
      createdAt: at(1_000),
      id: "m",
    });
  });

  it("is when they joined the family in General and family rooms", () => {
    expect(unreadStartOf({ position: undefined, joinedAt: at(5_000), addedAt: null })).toEqual({
      createdAt: at(5_000),
      id: null,
    });
  });

  it("is when they were added, for a member added after joining", () => {
    expect(unreadStartOf({ position: undefined, joinedAt: at(5_000), addedAt: at(6_000) })).toEqual(
      { createdAt: at(6_000), id: null },
    );
  });

  it("is when they joined, for a room made before them with them in it", () => {
    expect(unreadStartOf({ position: undefined, joinedAt: at(5_000), addedAt: at(4_000) })).toEqual(
      { createdAt: at(5_000), id: null },
    );
  });
});
