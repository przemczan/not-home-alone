import {
  DEFAULT_CATEGORY,
  DEFAULT_QUANTITY,
  type ShoppingItem,
  type ShoppingItemChanges,
  type ShoppingList,
  type ShoppingListDetails,
} from "@nothomealone/contracts";
import type { NewItemFields, OutboxEntry } from "./outbox.ts";

/** An item as shown: the server's, with the member's waiting changes on top. */
export type ShownItem = ShoppingItem & {
  /** Whether a change of this member to it is still in the outbox. */
  readonly waiting: boolean;
};

/** A list as shown, its items in the server's order with the waiting changes placed in it. */
export interface ShownList {
  readonly list: ShoppingList;
  readonly items: readonly ShownItem[];
}

/** A note as the server keeps it: trimmed, and none once empty. */
function keptNote(note: string | null | undefined): string | null {
  const trimmed = note?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

function addedItem(entry: OutboxEntry, fields: NewItemFields): ShoppingItem {
  return {
    id: entry.itemId,
    name: fields.name.trim(),
    quantity: fields.quantity ?? DEFAULT_QUANTITY,
    unit: fields.unit ?? null,
    category: fields.category ?? DEFAULT_CATEGORY,
    note: keptNote(fields.note),
    addedBy: entry.memberId,
    addedAt: entry.createdAt,
    boughtBy: null,
    boughtAt: null,
  };
}

function editedItem(item: ShoppingItem, changes: ShoppingItemChanges): ShoppingItem {
  return {
    ...item,
    ...(changes.name === undefined ? {} : { name: changes.name.trim() }),
    ...(changes.quantity === undefined ? {} : { quantity: changes.quantity }),
    ...(changes.unit === undefined ? {} : { unit: changes.unit }),
    ...(changes.category === undefined ? {} : { category: changes.category }),
    ...(changes.note === undefined ? {} : { note: keptNote(changes.note) }),
  };
}

/**
 * The item after one waiting change, as the server would make it (docs/live-updates/spec.md ›
 * Offline shopping list); undefined when the change alters nothing, as a tick on a bought item.
 */
function changed(item: ShoppingItem, entry: OutboxEntry): ShoppingItem | undefined {
  if (entry.kind === "edit") return editedItem(item, entry.fields);
  if (entry.kind === "tick") {
    // A tick on a bought item keeps the first buyer and time.
    return item.boughtBy === null
      ? { ...item, boughtBy: entry.memberId, boughtAt: entry.createdAt }
      : undefined;
  }
  if (entry.kind === "untick" && item.boughtBy !== null) {
    return { ...item, boughtBy: null, boughtAt: null };
  }
  return undefined;
}

/** Where the items go, first to last; the server's own order holds within each place. */
const places = {
  toBuy: 0,
  /** Unticked here: after those the server has to buy. */
  untickedHere: 1,
  /** Added here: after the server's unbought items, in the order they were added. */
  addedHere: 2,
  /** Ticked here: first among the bought, which are last bought first. */
  tickedHere: 3,
  bought: 4,
} as const;

function placeOf(item: ShoppingItem, fromServer: ShoppingItem | undefined): number {
  const boughtOnServer = fromServer !== undefined && fromServer.boughtBy !== null;
  if (item.boughtBy === null) {
    if (fromServer === undefined) return places.addedHere;
    return boughtOnServer ? places.untickedHere : places.toBuy;
  }
  return boughtOnServer ? places.bought : places.tickedHere;
}

/** Among the items ticked here, the last ticked first; the others keep their order. */
function byTickTime(a: ShoppingItem, b: ShoppingItem, place: number): number {
  if (place !== places.tickedHere) return 0;
  return Date.parse(b.boughtAt ?? "") - Date.parse(a.boughtAt ?? "");
}

/**
 * The list with the member's waiting changes applied, in the order they were made: an add makes
 * a new item unless the server already has it, a tick or untick sets who bought it, and an edit
 * changes its fields. The server's order stays for its items: not bought first, the screen grouping
 * them by the family's category order, then bought; an item added here comes after the server's
 * unbought items, and one ticked here first among the bought.
 */
export function shownList(
  snapshot: ShoppingListDetails,
  pending: readonly OutboxEntry[],
): ShownList {
  const fromServer = new Map(snapshot.items.map((item) => [item.id, item]));
  const shown = new Map<string, ShownItem>(
    snapshot.items.map((item) => [item.id, { ...item, waiting: false }]),
  );
  for (const entry of pending) {
    if (entry.listId !== snapshot.list.id) continue;
    const item = shown.get(entry.itemId);
    if (entry.kind === "add") {
      if (item === undefined) {
        shown.set(entry.itemId, { ...addedItem(entry, entry.fields), waiting: true });
      }
      continue;
    }
    const next = item === undefined ? undefined : changed(item, entry);
    if (next !== undefined) shown.set(entry.itemId, { ...next, waiting: true });
  }

  const items = [...shown.values()]
    .map((item, position) => ({ item, position, place: placeOf(item, fromServer.get(item.id)) }))
    .toSorted(
      (a, b) => a.place - b.place || byTickTime(a.item, b.item, a.place) || a.position - b.position,
    )
    .map(({ item }) => item);
  // The list's own counts follow the waiting changes too, as the server's would.
  const openHere = items.filter((item) => item.boughtBy === null).length;
  const openOnServer = snapshot.items.filter((item) => item.boughtBy === null).length;
  const boughtHere = items.length - openHere;
  const boughtOnServer = snapshot.items.length - openOnServer;
  return {
    list: {
      ...snapshot.list,
      openItemCount: snapshot.list.openItemCount + openHere - openOnServer,
      boughtItemCount: snapshot.list.boughtItemCount + boughtHere - boughtOnServer,
    },
    items,
  };
}
