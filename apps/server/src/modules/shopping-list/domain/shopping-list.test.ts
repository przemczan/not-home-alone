import { describe, expect, it } from "vitest";
import { InvalidName } from "./errors.ts";
import { newList, renamed } from "./shopping-list.ts";

const at = new Date("2026-03-01T09:00:00.000Z");

describe("a list", () => {
  it("is made with its name trimmed, owned by its maker", () => {
    const list = newList({ id: "list", familyId: "family", name: " Shop ", ownerId: "owner", at });
    expect(list).toEqual({
      id: "list",
      familyId: "family",
      name: "Shop",
      ownerId: "owner",
      createdAt: at,
      updatedAt: at,
    });
  });

  it("is renamed under the same rules", () => {
    const list = newList({ id: "list", familyId: "family", name: "Shop", ownerId: "owner", at });
    const later = new Date(at.getTime() + 1000);
    expect(renamed(list, " Party ", later)).toEqual({ ...list, name: "Party", updatedAt: later });
    expect(() => renamed(list, "x".repeat(81), later)).toThrow(InvalidName);
  });
});
