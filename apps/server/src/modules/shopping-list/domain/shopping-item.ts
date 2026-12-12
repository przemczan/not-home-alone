import { normalizeItemName } from "./names.ts";

/** Who ticked an item as bought, and when: both or neither, so one type holds the two. */
export interface Purchase {
  readonly by: string;
  readonly at: Date;
}

/** An item on a list; quantities, notes and history come in a later part. */
export interface ShoppingItem {
  readonly id: string;
  readonly familyId: string;
  readonly listId: string;
  readonly name: string;
  readonly addedBy: string;
  readonly addedAt: Date;
  /** Null while the item is not bought. */
  readonly bought: Purchase | null;
  readonly updatedAt: Date;
}

/** An item after a tick or an untick, and whether that changed it, so an unchanged one sends no event. */
export interface ItemChange {
  readonly item: ShoppingItem;
  readonly changed: boolean;
}

/** A new, unbought item, added by `addedBy`, its name checked against the name rules. */
export function newItem(details: {
  readonly id: string;
  readonly familyId: string;
  readonly listId: string;
  readonly name: string;
  readonly addedBy: string;
  readonly at: Date;
}): ShoppingItem {
  return {
    id: details.id,
    familyId: details.familyId,
    listId: details.listId,
    name: normalizeItemName(details.name),
    addedBy: details.addedBy,
    addedAt: details.at,
    bought: null,
    updatedAt: details.at,
  };
}

/**
 * Ticks the item as bought by `memberId`. An item ticked already keeps its first buyer and time,
 * so two members ticking it at once both see who bought it first.
 */
export function tick(item: ShoppingItem, memberId: string, at: Date): ItemChange {
  if (item.bought !== null) return { item, changed: false };
  return { item: { ...item, bought: { by: memberId, at }, updatedAt: at }, changed: true };
}

/** Unticks the item, clearing who bought it and when; an unticked item stays as it is. */
export function untick(item: ShoppingItem, at: Date): ItemChange {
  if (item.bought === null) return { item, changed: false };
  return { item: { ...item, bought: null, updatedAt: at }, changed: true };
}

/**
 * The order a list shows its items in: unbought first, oldest added first; then bought, last
 * bought first. Ties fall back to the id, so the order is the same on every read.
 */
export function inShoppingOrder(items: readonly ShoppingItem[]): ShoppingItem[] {
  const open = items.filter((item) => item.bought === null);
  const bought = items.filter((item) => item.bought !== null);
  return [
    ...open.toSorted((a, b) => a.addedAt.getTime() - b.addedAt.getTime() || byId(a, b)),
    ...bought.toSorted(
      (a, b) => (b.bought?.at.getTime() ?? 0) - (a.bought?.at.getTime() ?? 0) || byId(a, b),
    ),
  ];
}

function byId(a: ShoppingItem, b: ShoppingItem): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
