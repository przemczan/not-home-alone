import type { ShoppingList } from "@nothomealone/contracts";
import { afterEach, beforeEach, expect, it } from "vitest";
import {
  callAction,
  changeAssistantSettings,
  connectAssistant,
  requestAs,
  type ConnectedAssistant,
} from "../../../../../test/support/assistants.ts";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";

let family: Family;
let parent: SignedInTestMember;
let otherParent: SignedInTestMember;
let assistant: ConnectedAssistant;

beforeEach(async () => {
  family = await makeFamily();
  parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  otherParent = await family.makeSignedInMember({ role: "parent" });
  await changeAssistantSettings(family, parent);
  assistant = await connectAssistant(family, parent, { modules: ["shopping-list"] });
});
afterEach(async () => {
  await family.close();
});

async function makeList(name: string, isPrivate = false): Promise<ShoppingList> {
  const made = await requestAs(family, parent, "POST", "/api/v1/shopping-list/lists", {
    name,
    private: isPrivate,
  });
  expect(made.statusCode, made.body).toBe(201);
  return made.json<ShoppingList>();
}

it("adds items once when sent again, and lists what is to buy beside empty lists", async () => {
  const groceries = await makeList("Groceries");
  const empty = await makeList("Hardware");
  const asked = {
    listId: groceries.id,
    items: [{ name: "Milk", quantity: 2, unit: "l", note: "Oat" }, { name: "Bread" }],
  };
  const added = await callAction(family, assistant, "add_shopping_items", asked);
  expect(await callAction(family, assistant, "add_shopping_items", asked)).toEqual(added);
  expect(Object.keys(added).toSorted()).toEqual(["itemIds", "link", "listId"]);

  const listed = await callAction(family, assistant, "list_shopping");
  // Made at the same moment of the test's clock, so their order is by id.
  expect(listed["lists"]).toHaveLength(2);
  expect(listed["lists"]).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: groceries.id, toBuy: 2 }),
      expect.objectContaining({ id: empty.id, toBuy: 0 }),
    ]),
  );
  expect(listed["items"]).toHaveLength(2);
  const read = await callAction(family, assistant, "read", {
    kind: "shopping-list",
    id: groceries.id,
  });
  expect(read["items"]).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ name: "Milk", quantity: 2, unit: "l", note: "Oat" }),
    ]),
  );
  const found = await callAction(family, assistant, "find", { words: "mil" });
  expect(found["items"]).toEqual([
    expect.objectContaining({ kind: "shopping-list", id: groceries.id, title: "Milk" }),
  ]);
});

it("refuses more than 30 items at once", async () => {
  const list = await makeList("Groceries");
  const items = Array.from({ length: 31 }, (_, index) => ({ name: `Item ${String(index)}` }));
  const refused = await callAction(family, assistant, "add_shopping_items", {
    listId: list.id,
    items,
  });
  expect(refused.refused).toBeDefined();
});

it("can't find, list, read or add to another member's private list", async () => {
  const theirs = await makeList("Surprise gifts", true);
  const own = await connectAssistant(family, otherParent, { modules: ["shopping-list"] });
  expect(await callAction(family, own, "find", { words: "surprise" })).toEqual({ items: [] });
  expect(await callAction(family, own, "list_shopping")).toEqual({ lists: [], items: [] });
  for (const [name, input] of [
    ["list_shopping", { listId: theirs.id }],
    ["read", { kind: "shopping-list", id: theirs.id }],
    ["add_shopping_items", { listId: theirs.id, items: [{ name: "Seen" }] }],
  ] as const) {
    expect((await callAction(family, own, name, input)).refused, name).toContain("no such");
  }
});
