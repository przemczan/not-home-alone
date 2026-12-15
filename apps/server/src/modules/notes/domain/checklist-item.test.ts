import { describe, expect, it } from "vitest";
import {
  changedItem,
  CHECKLIST_MAX_ITEMS,
  insertAfter,
  moveAfter,
  newChecklist,
  newChecklistItem,
  tick,
  untick,
  withoutItem,
  type ChecklistItem,
} from "./checklist-item.ts";
import { InvalidChecklistItem } from "./errors.ts";

const at = new Date("2026-03-01T09:00:00.000Z");
const later = new Date(at.getTime() + 1000);

function item(id: string, text = id, indent = 0): ChecklistItem {
  return newChecklistItem({
    id,
    familyId: "family",
    noteId: "note",
    text,
    indent,
    by: "adder",
    at,
  });
}

/** A checklist of the given ids, in order, numbered 0 to n-1. */
function checklist(...ids: string[]): ChecklistItem[] {
  return ids.reduce<ChecklistItem[]>(
    (items, id) => insertAfter(items, item(id), undefined).items,
    [],
  );
}

function order(items: readonly ChecklistItem[]): string[] {
  return items.map((each) => each.id);
}

function positions(items: readonly ChecklistItem[]): number[] {
  return items.map((each) => each.position);
}

describe("a checklist item", () => {
  it("is made not ticked, added and last changed by its maker, its text trimmed", () => {
    expect(item("milk", "  Milk ", 1)).toEqual({
      id: "milk",
      familyId: "family",
      noteId: "note",
      text: "Milk",
      indent: 1,
      position: 0,
      ticked: null,
      addedBy: "adder",
      addedAt: at,
      updatedBy: "adder",
      updatedAt: at,
    });
  });

  it("has 1 to 200 characters once trimmed", () => {
    expect(item("long", ` ${"x".repeat(200)} `).text).toHaveLength(200);
    expect(() => item("empty", "   ")).toThrow(InvalidChecklistItem);
    expect(() => item("long", "x".repeat(201))).toThrow(InvalidChecklistItem);
  });

  it("is indented 0 or 1 levels, a whole number", () => {
    for (const indent of [-1, 2, 0.5]) {
      expect(() => item("bad", "Bad", indent)).toThrow(InvalidChecklistItem);
    }
  });

  it("changes its text, its indent or both, naming who changed it", () => {
    const made = item("milk", "Milk");
    expect(changedItem(made, { text: " Oat milk " }, "changer", later)).toEqual({
      item: { ...made, text: "Oat milk", updatedBy: "changer", updatedAt: later },
      changed: true,
    });
    expect(changedItem(made, { indent: 1 }, "changer", later).item.indent).toBe(1);
    expect(() => changedItem(made, { text: "" }, "changer", later)).toThrow(InvalidChecklistItem);
  });

  it("reports a change to the same text and indent unchanged, keeping who changed it last", () => {
    const made = item("milk", "Milk");
    expect(changedItem(made, { text: " Milk ", indent: 0 }, "changer", later)).toEqual({
      item: made,
      changed: false,
    });
  });
});

describe("ticking a checklist item", () => {
  it("records who ticked it and when, without changing who changed it last", () => {
    const { item: ticked, changed } = tick(item("milk"), "ticker", later);
    expect(changed).toBe(true);
    expect(ticked.ticked).toEqual({ by: "ticker", at: later });
    expect(ticked.updatedAt).toEqual(at);
  });

  it("keeps the first tick on a second, reported unchanged", () => {
    const first = tick(item("milk"), "first", at).item;
    expect(tick(first, "second", later)).toEqual({ item: first, changed: false });
  });

  it("unticks, and leaves an item not ticked as it is", () => {
    const made = item("milk");
    expect(untick(tick(made, "ticker", later).item)).toEqual({ item: made, changed: true });
    expect(untick(made)).toEqual({ item: made, changed: false });
  });
});

describe("a checklist's order", () => {
  it("adds an item last, first, or after another, numbering every item 0 to n-1", () => {
    const items = checklist("a", "b");
    expect(order(insertAfter(items, item("c"), undefined).items)).toEqual(["a", "b", "c"]);
    expect(order(insertAfter(items, item("c"), null).items)).toEqual(["c", "a", "b"]);
    const between = insertAfter(items, item("c"), "a");
    expect(order(between.items)).toEqual(["a", "c", "b"]);
    expect(positions(between.items)).toEqual([0, 1, 2]);
    expect(between.added).toEqual({ ...item("c"), position: 1 });
  });

  it("holds at most 200 items, and adds after an item on it only", () => {
    const full = Array.from({ length: CHECKLIST_MAX_ITEMS }, (_, index) => ({
      ...item(String(index)),
      position: index,
    }));
    expect(() => insertAfter(full, item("one more"), undefined)).toThrow(InvalidChecklistItem);
    expect(() => insertAfter(checklist("a"), item("b"), "missing")).toThrow(InvalidChecklistItem);
  });

  it("moves an item first or after another, naming who moved it", () => {
    const items = checklist("a", "b", "c");
    const first = moveAfter(items, "c", null, "mover", later);
    expect(order(first.items)).toEqual(["c", "a", "b"]);
    expect(positions(first.items)).toEqual([0, 1, 2]);
    expect(first.moved).toEqual({
      item: { ...item("c"), position: 0, updatedBy: "mover", updatedAt: later },
      changed: true,
    });
    expect(order(moveAfter(items, "a", "b", "mover", later).items)).toEqual(["b", "a", "c"]);
    expect(order(moveAfter(items, "a", "c", "mover", later).items)).toEqual(["b", "c", "a"]);
  });

  it("reports a move to where the item is already unchanged", () => {
    const items = checklist("a", "b", "c");
    const stays = moveAfter(items, "b", "a", "mover", later);
    expect(stays.items).toEqual(items);
    expect(stays.moved).toEqual({ item: items[1], changed: false });
    expect(moveAfter(items, "a", null, "mover", later).moved.changed).toBe(false);
  });

  it("refuses a move after the item itself or after an item not on the checklist", () => {
    const items = checklist("a", "b");
    expect(() => moveAfter(items, "a", "a", "mover", later)).toThrow(InvalidChecklistItem);
    expect(() => moveAfter(items, "a", "missing", "mover", later)).toThrow(InvalidChecklistItem);
  });

  it("numbers the items left 0 to n-1 once one is deleted", () => {
    const left = withoutItem(checklist("a", "b", "c"), "a");
    expect(order(left)).toEqual(["b", "c"]);
    expect(positions(left)).toEqual([0, 1]);
  });
});

/** A new note's checklist of `items`, their ids numbered from item-0. */
function newChecklistOf(items: readonly { readonly text: string; readonly indent: number }[]) {
  let next = 0;
  return newChecklist({
    familyId: "family",
    noteId: "note",
    items,
    newId: () => `item-${String(next++)}`,
    by: "owner",
    at,
  });
}

describe("a new note's checklist", () => {
  it("keeps the items in their order, numbered 0 to n-1, their text trimmed", () => {
    const items = newChecklistOf([
      { text: " Socks ", indent: 0 },
      { text: "Wool", indent: 1 },
    ]);
    expect(items.map((each) => [each.id, each.text, each.indent, each.position])).toEqual([
      ["item-0", "Socks", 0, 0],
      ["item-1", "Wool", 1, 1],
    ]);
  });

  it("holds at most 200 items, each checked as a new item is", () => {
    const full = Array.from({ length: CHECKLIST_MAX_ITEMS }, () => ({ text: "x", indent: 0 }));
    expect(newChecklistOf(full)).toHaveLength(CHECKLIST_MAX_ITEMS);
    expect(() => newChecklistOf([...full, { text: "x", indent: 0 }])).toThrow(InvalidChecklistItem);
    expect(() => newChecklistOf([{ text: " ", indent: 0 }])).toThrow(InvalidChecklistItem);
    expect(() => newChecklistOf([{ text: "x", indent: 2 }])).toThrow(InvalidChecklistItem);
  });
});
