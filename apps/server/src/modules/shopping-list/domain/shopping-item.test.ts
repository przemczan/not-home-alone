import { describe, expect, it } from "vitest";
import { InvalidName } from "./errors.ts";
import { inShoppingOrder, newItem, tick, untick, type ShoppingItem } from "./shopping-item.ts";

const addedAt = new Date("2026-03-01T09:00:00.000Z");
const later = (minutes: number): Date => new Date(addedAt.getTime() + minutes * 60_000);

function item(overrides: Partial<ShoppingItem> = {}): ShoppingItem {
  return {
    ...newItem({
      id: "item",
      familyId: "family",
      listId: "list",
      name: "milk",
      addedBy: "adder",
      at: addedAt,
    }),
    ...overrides,
  };
}

describe("a new item", () => {
  it("is not bought, with its name trimmed and checked", () => {
    expect(item()).toEqual(
      expect.objectContaining({ name: "milk", bought: null, addedAt, updatedAt: addedAt }),
    );
    expect(() => newItem({ ...item(), name: " ", at: addedAt })).toThrow(InvalidName);
  });
});

describe("ticking", () => {
  it("records the buyer and the time", () => {
    const { item: ticked, changed } = tick(item(), "buyer", later(5));
    expect(changed).toBe(true);
    expect(ticked.bought).toEqual({ by: "buyer", at: later(5) });
    expect(ticked.updatedAt).toEqual(later(5));
  });

  it("keeps the first buyer and time on a second tick, reported unchanged", () => {
    const first = tick(item(), "first", later(5)).item;
    const second = tick(first, "second", later(6));
    expect(second.changed).toBe(false);
    expect(second.item).toBe(first);
    expect(second.item.bought).toEqual({ by: "first", at: later(5) });
  });
});

describe("unticking", () => {
  it("clears the buyer and the time", () => {
    const ticked = tick(item(), "buyer", later(5)).item;
    const { item: unticked, changed } = untick(ticked, later(7));
    expect(changed).toBe(true);
    expect(unticked.bought).toBeNull();
    expect(unticked.updatedAt).toEqual(later(7));
  });

  it("leaves an unticked item unchanged", () => {
    const open = item();
    expect(untick(open, later(7))).toEqual({ item: open, changed: false });
  });
});

describe("the order a list shows", () => {
  it("puts unbought items first, oldest added first, then bought ones, last bought first", () => {
    const newerOpen = item({ id: "newer-open", addedAt: later(2) });
    const olderOpen = item({ id: "older-open", addedAt: later(1) });
    const boughtFirst = item({ id: "bought-first", bought: { by: "m", at: later(10) } });
    const boughtLast = item({ id: "bought-last", bought: { by: "m", at: later(20) } });
    expect(
      inShoppingOrder([boughtFirst, newerOpen, boughtLast, olderOpen]).map((each) => each.id),
    ).toEqual(["older-open", "newer-open", "bought-last", "bought-first"]);
  });
});
