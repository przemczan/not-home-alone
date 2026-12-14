import { describe, expect, it } from "vitest";
import { historyCutoff, recordPurchase, type HistoryEntry } from "./history.ts";
import { newItem, type ShoppingItem } from "./shopping-item.ts";

const boughtAt = new Date("2026-03-01T09:00:00.000Z");
const later = (minutes: number): Date => new Date(boughtAt.getTime() + minutes * 60_000);

function item(fields: Partial<Parameters<typeof newItem>[0]> = {}): ShoppingItem {
  return newItem({
    id: "item",
    familyId: "family",
    listId: "list",
    name: "Milk",
    addedBy: "adder",
    at: boughtAt,
    ...fields,
  });
}

const first: HistoryEntry = recordPurchase(
  undefined,
  item({ quantity: 2, unit: "l", category: "dairy" }),
  boughtAt,
  false,
  "entry",
);

describe("recording a purchase", () => {
  it("makes an entry on a name's first buy, keyed trimmed and lower case", () => {
    expect(first).toEqual({
      id: "entry",
      familyId: "family",
      nameKey: "milk",
      name: "Milk",
      category: "dairy",
      unit: "l",
      lastQuantity: 2,
      timesBought: 1,
      lastBoughtAt: boughtAt,
      updatedAt: boughtAt,
    });
  });

  it("adds a buy, taking the newest name, unit and quantity", () => {
    const next = recordPurchase(
      first,
      item({ name: "milk", quantity: 1, unit: null, category: "beverages" }),
      later(5),
      false,
      "unused",
    );
    expect(next).toEqual({
      ...first,
      name: "milk",
      category: "beverages",
      unit: null,
      lastQuantity: 1,
      timesBought: 2,
      lastBoughtAt: later(5),
      updatedAt: later(5),
    });
  });

  it("keeps the category learned before when the item is in the default category", () => {
    const next = recordPurchase(first, item({ quantity: 3 }), later(5), false, "unused");
    expect(next).toMatchObject({ category: "dairy", lastQuantity: 3, timesBought: 2 });
  });

  it("counts a re-tick after an untick once, refreshing when last bought", () => {
    const next = recordPurchase(first, item({ quantity: 4 }), later(5), true, "unused");
    expect(next).toMatchObject({ timesBought: 1, lastBoughtAt: later(5), lastQuantity: 4 });
  });

  it("never rolls an entry back for a tick older than its last buy", () => {
    const newest = recordPurchase(
      first,
      item({ quantity: 5, unit: "l" }),
      later(10),
      false,
      "unused",
    );
    const late = recordPurchase(
      newest,
      item({ name: "MILK", quantity: 9, unit: "ml", category: "frozen" }),
      later(5),
      false,
      "unused",
    );
    expect(late).toMatchObject({
      name: "Milk",
      category: "dairy",
      unit: "l",
      lastQuantity: 5,
      timesBought: 3,
      lastBoughtAt: later(10),
      updatedAt: later(10),
    });
  });
});

describe("the history cutoff", () => {
  it("is 12 calendar months before, in UTC", () => {
    expect(historyCutoff(new Date("2026-12-13T10:30:00.000Z"))).toEqual(
      new Date("2025-12-13T10:30:00.000Z"),
    );
    expect(historyCutoff(new Date("2026-01-31T00:00:00.000Z"))).toEqual(
      new Date("2025-01-31T00:00:00.000Z"),
    );
  });

  it("falls on the month's last day for a day the month lacks", () => {
    expect(historyCutoff(new Date("2028-02-29T12:00:00.000Z"))).toEqual(
      new Date("2027-02-28T12:00:00.000Z"),
    );
  });
});
