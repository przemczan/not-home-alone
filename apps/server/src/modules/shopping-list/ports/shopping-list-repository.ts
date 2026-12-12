import type { ShoppingItem } from "../domain/shopping-item.ts";
import type { ShoppingList, ShoppingListSummary } from "../domain/shopping-list.ts";

/**
 * The family's lists and their items; every call names the family it reads or changes, and an id
 * of another family is never found.
 */
export interface ShoppingListRepository {
  /** Every list of the family, oldest first, each with its open item count. */
  listSummaries(familyId: string): ShoppingListSummary[];
  findList(familyId: string, listId: string): ShoppingList | undefined;
  /** How many of the list's items are not bought yet. */
  openItemCount(familyId: string, listId: string): number;
  addList(list: ShoppingList): void;
  /** Saves the list's name and `updatedAt`. */
  updateList(list: ShoppingList): void;

  /** The list's items, in no particular order. */
  itemsOf(familyId: string, listId: string): ShoppingItem[];
  findItem(familyId: string, itemId: string): ShoppingItem | undefined;
  addItem(item: ShoppingItem): void;
  /** Saves who bought the item and when, and its `updatedAt`. */
  updatePurchase(item: ShoppingItem): void;
}
