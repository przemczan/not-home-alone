import { ShoppingItemNotFound, ShoppingListNotFound } from "../domain/errors.ts";
import type { ShoppingItem } from "../domain/shopping-item.ts";
import { canSee, type ShoppingList, type ShoppingListSummary } from "../domain/shopping-list.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { Actor } from "./actor.ts";

/**
 * The list, if the member sees it. Throws `ShoppingListNotFound` for a list that isn't the
 * family's, and for another member's private list, so no answer tells that one exists.
 */
export function visibleList(
  lists: ShoppingListRepository,
  actor: Actor,
  listId: string,
): ShoppingList {
  const list = lists.findList(actor.familyId, listId);
  if (list === undefined || !canSee(list, actor.memberId)) throw new ShoppingListNotFound();
  return list;
}

/**
 * The item with its list, if the member sees the list. Throws `ShoppingItemNotFound` for an item
 * that isn't the family's, and for an item on another member's private list.
 */
export function visibleItem(
  lists: ShoppingListRepository,
  actor: Actor,
  itemId: string,
): { readonly item: ShoppingItem; readonly list: ShoppingList } {
  const item = lists.findItem(actor.familyId, itemId);
  if (item === undefined) throw new ShoppingItemNotFound();
  const list = lists.findList(actor.familyId, item.listId);
  if (list === undefined || !canSee(list, actor.memberId)) throw new ShoppingItemNotFound();
  return { item, list };
}

/** The list as the member's lists screen shows it: its open item count and their own pin. */
export function summaryOf(
  lists: ShoppingListRepository,
  actor: Actor,
  list: ShoppingList,
): ShoppingListSummary {
  return {
    list,
    openItemCount: lists.openItemCount(actor.familyId, list.id),
    pinned: lists.isPinned(actor.familyId, list.id, actor.memberId),
  };
}
