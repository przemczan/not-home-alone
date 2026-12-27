import { ShoppingListArchived } from "./errors.ts";
import { normalizeListName } from "./names.ts";
import { mayDeleteAnyones, type Deleter, type ShoppingItem } from "./shopping-item.ts";

/**
 * Who sees a list: every member with view, or its owner alone
 * (docs/shopping-list/decisions/0001-private-lists.md).
 */
export type Visibility = "shared" | "private";

/** A list of the family, shared or private to its owner. */
export interface ShoppingList {
  readonly id: string;
  readonly familyId: string;
  readonly name: string;
  /** The member who made the list. */
  readonly ownerId: string;
  readonly visibility: Visibility;
  /** When the list was archived, so its items and name are read-only; null while it isn't. */
  readonly archivedAt: Date | null;
  readonly createdAt: Date;
  /** When the list's own fields last changed; adding or ticking its items leaves it. */
  readonly updatedAt: Date;
}

/** How many of a list's items are not bought yet, and how many are bought and not yet cleared. */
export interface ShoppingItemCounts {
  readonly openItemCount: number;
  readonly boughtItemCount: number;
}

/**
 * A list with its item counts, and whether the member reading it pinned it, as the lists screen
 * shows it.
 */
export interface ShoppingListSummary extends ShoppingItemCounts {
  readonly list: ShoppingList;
  readonly pinned: boolean;
}

/** The counts of `items`, all of one list. */
export function itemCountsOf(items: readonly ShoppingItem[]): ShoppingItemCounts {
  const boughtItemCount = items.filter((item) => item.bought !== null).length;
  return { openItemCount: items.length - boughtItemCount, boughtItemCount };
}

/**
 * A new list, owned by the member who made it, not archived, its name checked against the name
 * rules; shared unless made private.
 */
export function newList(details: {
  readonly id: string;
  readonly familyId: string;
  readonly name: string;
  readonly ownerId: string;
  readonly visibility: Visibility;
  readonly at: Date;
}): ShoppingList {
  return {
    id: details.id,
    familyId: details.familyId,
    name: normalizeListName(details.name),
    ownerId: details.ownerId,
    visibility: details.visibility,
    archivedAt: null,
    createdAt: details.at,
    updatedAt: details.at,
  };
}

/** The list under a new name; renaming to the same name still counts as a change. */
export function renamed(list: ShoppingList, name: string, at: Date): ShoppingList {
  return { ...list, name: normalizeListName(name), updatedAt: at };
}

/**
 * Whether the member sees the list: a shared one, or one they own. A Parent or an admin is no
 * exception; null, an integration session, sees shared lists only.
 */
export function canSee(list: ShoppingList, memberId: string | null): boolean {
  return list.visibility === "shared" || (memberId !== null && list.ownerId === memberId);
}

/**
 * Throws `ShoppingListArchived` for an archived list, whose items and name are read-only until it
 * is restored; restoring, deleting, pinning and sharing it don't ask.
 */
export function checkNotArchived(list: ShoppingList): void {
  if (list.archivedAt !== null) throw new ShoppingListArchived();
}

/** The list shared with the family; a shared list stays as it is, as sharing is one way. */
export function shared(list: ShoppingList, at: Date): ShoppingList {
  if (list.visibility === "shared") return list;
  return { ...list, visibility: "shared", updatedAt: at };
}

/** The list archived at `at`; an archived list keeps the time it was first archived. */
export function archived(list: ShoppingList, at: Date): ShoppingList {
  if (list.archivedAt !== null) return list;
  return { ...list, archivedAt: at, updatedAt: at };
}

/** The list restored from the archive; a list not archived stays as it is. */
export function restored(list: ShoppingList, at: Date): ShoppingList {
  if (list.archivedAt === null) return list;
  return { ...list, archivedAt: null, updatedAt: at };
}

/**
 * Whether the member may delete the list: its owner, a Parent or an admin
 * (docs/modules/decisions/0011-edit-and-delete-default.md), as for an item. Edit on the module is
 * checked first.
 */
export function mayDeleteList(list: ShoppingList, member: Deleter): boolean {
  return list.ownerId === member.memberId || mayDeleteAnyones(member);
}
