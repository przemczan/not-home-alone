import { describe, expect, it } from "vitest";
import { InvalidItemField, InvalidName } from "./errors.ts";
import {
  edited,
  inShoppingOrder,
  mayDelete,
  newItem,
  tick,
  untick,
  type ShoppingItem,
} from "./shopping-item.ts";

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

  it("takes quantity 1, no unit, category other and no note unless given", () => {
    expect(item()).toEqual(
      expect.objectContaining({ quantity: 1, unit: null, category: "other", note: null }),
    );
    const given = newItem({
      ...item(),
      quantity: 0.5,
      unit: "kg",
      category: "produce",
      note: "  ripe ones ",
      at: addedAt,
    });
    expect(given).toEqual(
      expect.objectContaining({
        quantity: 0.5,
        unit: "kg",
        category: "produce",
        note: "ripe ones",
      }),
    );
    expect(() => newItem({ ...item(), unit: "litre", at: addedAt })).toThrow(InvalidItemField);
  });
});

describe("editing", () => {
  const changes = {
    name: "oat milk",
    quantity: 2.25,
    unit: "l",
    category: "dairy",
    note: "the blue one",
  } as const;

  it("applies each field given on its own, leaving the others", () => {
    const original = item({ unit: "bottle", note: "cold" });
    for (const [field, value] of Object.entries(changes)) {
      const { item: changed, changed: didChange } = edited(original, { [field]: value }, later(3));
      expect(didChange, field).toBe(true);
      expect(changed, field).toEqual({ ...original, [field]: value, updatedAt: later(3) });
    }
  });

  it("clears the unit and the note with null, and an empty note is none", () => {
    const original = item({ unit: "bottle", note: "cold" });
    expect(edited(original, { unit: null, note: null }, later(3)).item).toEqual(
      expect.objectContaining({ unit: null, note: null }),
    );
    expect(edited(original, { note: "   " }, later(3)).item.note).toBeNull();
  });

  it("reports a change that alters nothing unchanged, keeping updatedAt", () => {
    const original = item({ unit: "kg", note: "cold" });
    expect(edited(original, {}, later(3))).toEqual({ item: original, changed: false });
    expect(
      edited(
        original,
        { name: " milk ", quantity: 1, unit: "kg", category: "other", note: " cold " },
        later(3),
      ),
    ).toEqual({ item: original, changed: false });
  });

  it("refuses a field its rules refuse", () => {
    expect(() => edited(item(), { quantity: 0 }, later(3))).toThrow(InvalidItemField);
    expect(() => edited(item(), { category: "toys" }, later(3))).toThrow(InvalidItemField);
    expect(() => edited(item(), { name: "" }, later(3))).toThrow(InvalidName);
  });
});

describe("who may delete an item", () => {
  const owned = item({ addedBy: "owner" });

  it("is its owner, a Parent or an admin", () => {
    expect(mayDelete(owned, { memberId: "owner", role: "child", isAdmin: false })).toBe(true);
    expect(mayDelete(owned, { memberId: "parent", role: "parent", isAdmin: false })).toBe(true);
    expect(mayDelete(owned, { memberId: "admin", role: "parent", isAdmin: true })).toBe(true);
  });

  it("is not a Child who isn't its owner", () => {
    expect(mayDelete(owned, { memberId: "child", role: "child", isAdmin: false })).toBe(false);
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

  it("groups unbought items by the category order, a category it lacks at the end", () => {
    const bread = item({ id: "bread", category: "bakery", addedAt: later(1) });
    const apples = item({ id: "apples", category: "produce", addedAt: later(2) });
    const soap = item({ id: "soap", category: "household", addedAt: later(3) });
    const cheese = item({ id: "cheese", category: "dairy", addedAt: later(4) });
    const pears = item({ id: "pears", category: "produce", addedAt: later(0) });
    const boughtSoap = item({
      id: "bought",
      category: "household",
      bought: { by: "m", at: later(9) },
    });
    // The order lacks produce and dairy: they come after, in the default order.
    const order = ["household", "bakery"];
    expect(
      inShoppingOrder([bread, apples, boughtSoap, soap, cheese, pears], order).map(
        (each) => each.id,
      ),
    ).toEqual(["soap", "bread", "pears", "apples", "cheese", "bought"]);
  });

  it("uses the default category order with none stored", () => {
    const other = item({ id: "other", category: "other", addedAt: later(0) });
    const produce = item({ id: "produce", category: "produce", addedAt: later(1) });
    expect(inShoppingOrder([other, produce]).map((each) => each.id)).toEqual(["produce", "other"]);
  });
});
