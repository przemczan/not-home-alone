import type { ShoppingList } from "@nothomealone/contracts";
import { expect, it } from "vitest";
import { listsToBuy } from "./today-lists.ts";

const list = (id: string, overrides: Partial<ShoppingList> = {}): ShoppingList => ({
  id,
  name: id,
  ownerId: "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e",
  createdAt: "2026-12-12T10:00:00.000Z",
  openItemCount: 1,
  boughtItemCount: 0,
  private: false,
  archivedAt: null,
  pinned: false,
  ...overrides,
});

const ids = (lists: readonly ShoppingList[]) => lists.map((entry) => entry.id);

it("keeps the lists with something to buy, and drops the empty and the archived", () => {
  const lists = [
    list("a"),
    list("empty", { openItemCount: 0, boughtItemCount: 4 }),
    list("archived", { archivedAt: "2026-12-13T10:00:00.000Z" }),
    list("b", { openItemCount: 5 }),
  ];
  expect(ids(listsToBuy(lists))).toEqual(["a", "b"]);
});

it("puts the pinned lists first and keeps the server's order within each group", () => {
  const lists = [list("a"), list("b", { pinned: true }), list("c"), list("d", { pinned: true })];
  expect(ids(listsToBuy(lists))).toEqual(["b", "d", "a", "c"]);
});

it("is empty when there are no lists, and leaves its input as it was", () => {
  expect(listsToBuy([])).toEqual([]);
  const lists = [list("a"), list("b", { pinned: true })];
  listsToBuy(lists);
  expect(ids(lists)).toEqual(["a", "b"]);
});
