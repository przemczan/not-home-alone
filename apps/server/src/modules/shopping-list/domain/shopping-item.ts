import { completed } from "./category-order.ts";
import {
  DEFAULT_CATEGORY,
  DEFAULT_QUANTITY,
  normalizeCategory,
  normalizeNote,
  normalizeQuantity,
  normalizeUnit,
  type CategoryKey,
  type UnitKey,
} from "./item-fields.ts";
import { normalizeItemName } from "./names.ts";

/** Who ticked an item as bought, and when: both or neither, so one type holds the two. */
export interface Purchase {
  readonly by: string;
  readonly at: Date;
}

/** An item on a list. */
export interface ShoppingItem {
  readonly id: string;
  readonly familyId: string;
  readonly listId: string;
  readonly name: string;
  /** How much to buy: positive, at most 9999, with at most 3 decimal places. */
  readonly quantity: number;
  /** The quantity's unit, or null for none. */
  readonly unit: UnitKey | null;
  readonly category: CategoryKey;
  /** Trimmed, at most 500 characters; null for none. */
  readonly note: string | null;
  readonly addedBy: string;
  readonly addedAt: Date;
  /** Null while the item is not bought. */
  readonly bought: Purchase | null;
  /**
   * Whether a tick already added the item to its history entry's times bought; it stays set after
   * an untick, so a re-tick counts once.
   */
  readonly countedInHistory: boolean;
  readonly updatedAt: Date;
}

/** An item after a change, and whether that changed it, so an unchanged one sends no event. */
export interface ItemChange {
  readonly item: ShoppingItem;
  readonly changed: boolean;
}

/** The fields a member gives a new item; those left out take their defaults. */
export interface NewItemFields {
  readonly name: string;
  readonly quantity?: number | undefined;
  readonly unit?: string | null | undefined;
  readonly category?: string | undefined;
  readonly note?: string | null | undefined;
}

/**
 * The fields to change on an item; a field left out (undefined) stays as it is, and null clears a
 * unit or a note.
 */
export interface ItemChanges {
  readonly name?: string | undefined;
  readonly quantity?: number | undefined;
  readonly unit?: string | null | undefined;
  readonly category?: string | undefined;
  readonly note?: string | null | undefined;
}

/** Who asks to delete an item or a list, for {@link mayDelete}. */
export interface Deleter {
  readonly memberId: string;
  readonly role: "parent" | "child";
  readonly isAdmin: boolean;
}

/**
 * A new, unbought item, added by `addedBy`, each field checked against its rules; quantity 1, no
 * unit, category `other` and no note unless given.
 */
export function newItem(
  details: NewItemFields & {
    readonly id: string;
    readonly familyId: string;
    readonly listId: string;
    readonly addedBy: string;
    readonly at: Date;
  },
): ShoppingItem {
  return {
    id: details.id,
    familyId: details.familyId,
    listId: details.listId,
    name: normalizeItemName(details.name),
    quantity: normalizeQuantity(details.quantity ?? DEFAULT_QUANTITY),
    unit: normalizeUnit(details.unit ?? null),
    category: normalizeCategory(details.category ?? DEFAULT_CATEGORY),
    note: normalizeNote(details.note ?? null),
    addedBy: details.addedBy,
    addedAt: details.at,
    bought: null,
    countedInHistory: false,
    updatedAt: details.at,
  };
}

/**
 * The item with the given fields changed, each on its own: only the fields given are checked and
 * applied, so two members changing different fields at once both keep theirs. A change that
 * leaves every field as it was is reported unchanged, keeping `updatedAt`.
 */
export function edited(item: ShoppingItem, changes: ItemChanges, at: Date): ItemChange {
  const next = {
    name: changes.name === undefined ? item.name : normalizeItemName(changes.name),
    quantity: changes.quantity === undefined ? item.quantity : normalizeQuantity(changes.quantity),
    unit: changes.unit === undefined ? item.unit : normalizeUnit(changes.unit),
    category: changes.category === undefined ? item.category : normalizeCategory(changes.category),
    note: changes.note === undefined ? item.note : normalizeNote(changes.note),
  };
  const changed =
    next.name !== item.name ||
    next.quantity !== item.quantity ||
    next.unit !== item.unit ||
    next.category !== item.category ||
    next.note !== item.note;
  if (!changed) return { item, changed: false };
  return { item: { ...item, ...next, updatedAt: at }, changed: true };
}

/**
 * Whether the member may delete the item: its owner (who added it), a Parent or an admin
 * (docs/modules/decisions/0011-edit-and-delete-default.md). Edit on the module is checked first.
 */
export function mayDelete(item: ShoppingItem, member: Deleter): boolean {
  return item.addedBy === member.memberId || mayDeleteAnyones(member);
}

/** Whether the member may delete what another member owns: a Parent or an admin. */
export function mayDeleteAnyones(member: Deleter): boolean {
  return member.role === "parent" || member.isAdmin;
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
 * The order a list shows its items in: unbought first, by the family's category order (a category
 * it lacks comes at the end), then oldest added first; then bought, last bought first. Ties fall
 * back to the id, so the order is the same on every read.
 */
export function inShoppingOrder(
  items: readonly ShoppingItem[],
  categoryOrder?: readonly string[],
): ShoppingItem[] {
  const rank = new Map(completed(categoryOrder).map((key, index) => [key, index]));
  const rankOf = (item: ShoppingItem): number => rank.get(item.category) ?? rank.size;
  const open = items.filter((item) => item.bought === null);
  const bought = items.filter((item) => item.bought !== null);
  return [
    ...open.toSorted(
      (a, b) => rankOf(a) - rankOf(b) || a.addedAt.getTime() - b.addedAt.getTime() || byId(a, b),
    ),
    ...bought.toSorted(
      (a, b) => (b.bought?.at.getTime() ?? 0) - (a.bought?.at.getTime() ?? 0) || byId(a, b),
    ),
  ];
}

function byId(a: ShoppingItem, b: ShoppingItem): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
