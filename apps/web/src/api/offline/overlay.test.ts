import { describe, expect, it } from "vitest";
import { shownList } from "./overlay.ts";
import {
  addEntry,
  editEntry,
  listDetails,
  MADE_AT,
  MEMBER_ID,
  shoppingItem,
  tickEntry,
} from "./testing.ts";

const milk = shoppingItem({ name: "Milk", category: "dairy" });
const bread = shoppingItem({ name: "Bread", category: "bakery" });
const soap = shoppingItem({
  name: "Soap",
  category: "household",
  boughtBy: MEMBER_ID,
  boughtAt: "2026-12-10T10:00:00.000Z",
});
const snapshot = listDetails([milk, bread, soap]);

function names(items: readonly { readonly name: string }[]) {
  return items.map((item) => item.name);
}

describe("shownList", () => {
  it("shows the server's list as it is when nothing waits", () => {
    const shown = shownList(snapshot, []);
    expect(shown.list).toEqual(snapshot.list);
    expect(shown.items).toEqual(snapshot.items.map((item) => ({ ...item, waiting: false })));
  });

  it("adds a new item with the defaults after the server's unbought items, waiting", () => {
    const add = addEntry({ name: " Eggs " });
    const shown = shownList(snapshot, [add]);
    expect(names(shown.items)).toEqual(["Milk", "Bread", "Eggs", "Soap"]);
    expect(shown.items[2]).toEqual({
      id: add.itemId,
      name: "Eggs",
      quantity: 1,
      unit: null,
      category: "other",
      note: null,
      addedBy: MEMBER_ID,
      addedAt: MADE_AT,
      boughtBy: null,
      boughtAt: null,
      waiting: true,
    });
    expect(shown.list).toMatchObject({ openItemCount: 3, boughtItemCount: 1 });
  });

  it("keeps the fields an add gives", () => {
    const add = addEntry({
      name: "Flour",
      quantity: 2,
      unit: "kg",
      category: "pantry",
      note: "fine",
    });
    expect(shownList(snapshot, [add]).items[2]).toMatchObject({
      name: "Flour",
      quantity: 2,
      unit: "kg",
      category: "pantry",
      note: "fine",
    });
  });

  it("doesn't add an item the server already has", () => {
    const add = addEntry({ name: "Milk" }, { changeId: milk.id });
    const shown = shownList(snapshot, [add]);
    expect(shown.items).toHaveLength(3);
    expect(shown.items[0]?.waiting).toBe(false);
  });

  it("ticks an item as bought by the member, first among the bought", () => {
    const shown = shownList(snapshot, [tickEntry(milk.id)]);
    expect(names(shown.items)).toEqual(["Bread", "Milk", "Soap"]);
    expect(shown.items[1]).toMatchObject({ boughtBy: MEMBER_ID, boughtAt: MADE_AT, waiting: true });
    // A tick moves one from open to bought.
    expect(snapshot.list).toMatchObject({ openItemCount: 2, boughtItemCount: 1 });
    expect(shown.list).toMatchObject({ openItemCount: 1, boughtItemCount: 2 });
  });

  it("puts the last ticked first among those ticked here", () => {
    const shown = shownList(snapshot, [
      tickEntry(milk.id, "tick", { createdAt: "2026-12-13T10:00:00.000Z" }),
      tickEntry(bread.id, "tick", { createdAt: "2026-12-13T10:05:00.000Z" }),
    ]);
    expect(names(shown.items)).toEqual(["Bread", "Milk", "Soap"]);
  });

  it("keeps the first tick of an item already bought, not waiting", () => {
    const shown = shownList(snapshot, [tickEntry(soap.id)]);
    expect(shown.items[2]).toEqual({ ...soap, waiting: false });
  });

  it("unticks a bought item, after those still to buy", () => {
    const shown = shownList(snapshot, [tickEntry(soap.id, "untick")]);
    expect(names(shown.items)).toEqual(["Milk", "Bread", "Soap"]);
    expect(shown.items[2]).toMatchObject({ boughtBy: null, boughtAt: null, waiting: true });
    expect(shown.list).toMatchObject({ openItemCount: 3, boughtItemCount: 0 });
  });

  it("applies an edit's fields alone, a null clearing", () => {
    const noted = shoppingItem({ name: "Butter", note: "salted", unit: "pack" });
    const shown = shownList(listDetails([noted]), [
      editEntry(noted.id, { quantity: 3, note: null }),
    ]);
    expect(shown.items[0]).toEqual({ ...noted, quantity: 3, note: null, waiting: true });
  });

  it("applies the changes in the order they were made", () => {
    const add = addEntry({ name: "Eggs" });
    const shown = shownList(snapshot, [
      add,
      editEntry(add.itemId, { name: "Free-range eggs" }),
      tickEntry(add.itemId),
    ]);
    expect(shown.items.find((item) => item.id === add.itemId)).toMatchObject({
      name: "Free-range eggs",
      boughtBy: MEMBER_ID,
      waiting: true,
    });
  });

  it("leaves out the changes of other lists and of items no longer there", () => {
    const shown = shownList(snapshot, [
      addEntry({ name: "Elsewhere" }, { listId: crypto.randomUUID() }),
      tickEntry(crypto.randomUUID()),
    ]);
    expect(names(shown.items)).toEqual(["Milk", "Bread", "Soap"]);
  });
});
