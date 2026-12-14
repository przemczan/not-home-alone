import { describe, expect, it } from "vitest";
import { canDeleteComment, newComment, type EventComment } from "./comment.ts";
import { InvalidComment } from "./errors.ts";
import type { CalendarActor } from "./event-permissions.ts";

const madeAt = new Date("2026-03-01T09:00:00.000Z");
const ids = {
  id: "comment",
  familyId: "family",
  eventId: "event",
  occurrence: null,
  authorId: "author",
};

/** A Child with view, unless `overrides` say otherwise. */
function actor(overrides: Partial<CalendarActor> = {}): CalendarActor {
  return { memberId: "someone", role: "child", isAdmin: false, permission: "view", ...overrides };
}

describe("a new comment", () => {
  it("is trimmed, and keeps who wrote it, on which event and when", () => {
    expect(newComment(ids, "  Bring the towels \n", madeAt)).toEqual({
      ...ids,
      body: "Bring the towels",
      createdAt: madeAt,
    } satisfies EventComment);
  });

  it("keeps the changed occurrence it is on", () => {
    const onOccurrence = { ...ids, occurrence: "2026-03-08T17:00" };
    expect(newComment(onOccurrence, "Later today", madeAt).occurrence).toBe("2026-03-08T17:00");
  });

  it("has 1–2000 characters once trimmed", () => {
    expect(newComment(ids, ` ${"x".repeat(2000)} `, madeAt).body).toHaveLength(2000);
    for (const body of ["", "   \n\t", "x".repeat(2001)]) {
      expect(() => newComment(ids, body, madeAt)).toThrow(InvalidComment);
    }
  });
});

describe("deleting a comment", () => {
  const comment = { authorId: "author" };

  it("is for its author, a Parent or an admin", () => {
    expect(canDeleteComment(actor({ memberId: "author" }), comment)).toBe(true);
    expect(canDeleteComment(actor({ role: "parent" }), comment)).toBe(true);
    expect(canDeleteComment(actor({ isAdmin: true }), comment)).toBe(true);
  });

  it("isn't for another Child", () => {
    expect(canDeleteComment(actor(), comment)).toBe(false);
  });
});
