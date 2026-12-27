import { describe, expect, it } from "vitest";
import { InvalidName, ShoppingListArchived } from "./errors.ts";
import {
  archived,
  canSee,
  checkNotArchived,
  mayDeleteList,
  newList,
  renamed,
  restored,
  shared,
  type Visibility,
} from "./shopping-list.ts";

const at = new Date("2026-03-01T09:00:00.000Z");
const later = new Date(at.getTime() + 1000);

function listOf(visibility: Visibility = "shared") {
  return newList({
    id: "list",
    familyId: "family",
    name: "Shop",
    ownerId: "owner",
    visibility,
    at,
  });
}

describe("a list", () => {
  it("is made with its name trimmed, owned by its maker, not archived", () => {
    const list = newList({
      id: "list",
      familyId: "family",
      name: " Shop ",
      ownerId: "owner",
      visibility: "private",
      at,
    });
    expect(list).toEqual({
      id: "list",
      familyId: "family",
      name: "Shop",
      ownerId: "owner",
      visibility: "private",
      archivedAt: null,
      createdAt: at,
      updatedAt: at,
    });
  });

  it("is renamed under the same rules", () => {
    const list = listOf();
    expect(renamed(list, " Party ", later)).toEqual({ ...list, name: "Party", updatedAt: later });
    expect(() => renamed(list, "x".repeat(81), later)).toThrow(InvalidName);
  });
});

describe("who sees a list", () => {
  it("is every member for a shared list", () => {
    expect(canSee(listOf("shared"), "owner")).toBe(true);
    expect(canSee(listOf("shared"), "someone else")).toBe(true);
  });

  it("is the owner alone for a private list", () => {
    expect(canSee(listOf("private"), "owner")).toBe(true);
    expect(canSee(listOf("private"), "someone else")).toBe(false);
    expect(canSee(listOf("private"), null)).toBe(false);
  });
});

describe("sharing a list", () => {
  it("shares a private list", () => {
    const list = listOf("private");
    expect(shared(list, later)).toEqual({ ...list, visibility: "shared", updatedAt: later });
  });

  it("leaves a shared list as it is, as sharing is one way", () => {
    const list = listOf("shared");
    expect(shared(list, later)).toBe(list);
  });
});

describe("archiving a list", () => {
  it("archives it once, keeping the first time", () => {
    const list = listOf();
    const once = archived(list, later);
    expect(once).toEqual({ ...list, archivedAt: later, updatedAt: later });
    expect(archived(once, new Date(later.getTime() + 1000))).toBe(once);
  });

  it("restores it once, and leaves a list not archived as it is", () => {
    const list = listOf();
    const back = restored(archived(list, later), later);
    expect(back).toEqual({ ...list, updatedAt: later });
    expect(restored(back, new Date(later.getTime() + 1000))).toBe(back);
  });

  it("refuses changes to an archived list only", () => {
    expect(() => checkNotArchived(listOf())).not.toThrow();
    expect(() => checkNotArchived(archived(listOf(), later))).toThrow(ShoppingListArchived);
  });
});

describe("who may delete a list", () => {
  const child = { role: "child", isAdmin: false } as const;

  it("is its owner, a Parent or an admin", () => {
    const list = listOf();
    expect(mayDeleteList(list, { ...child, memberId: "owner" })).toBe(true);
    expect(mayDeleteList(list, { memberId: "parent", role: "parent", isAdmin: false })).toBe(true);
    expect(mayDeleteList(list, { ...child, memberId: "admin", isAdmin: true })).toBe(true);
  });

  it("is never a Child who doesn't own it", () => {
    expect(mayDeleteList(listOf(), { ...child, memberId: "someone else" })).toBe(false);
  });
});
