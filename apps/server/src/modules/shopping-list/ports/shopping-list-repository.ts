import type { ShoppingItem } from "../domain/shopping-item.ts";
import type {
  ShoppingItemCounts,
  ShoppingList,
  ShoppingListSummary,
} from "../domain/shopping-list.ts";

/**
 * The family's lists and their items; every call names the family it reads or changes, and an id
 * of another family is never found.
 */
export interface ShoppingListRepository {
  /**
   * Every list of the family the viewer sees (shared, or their own private ones), archived ones
   * included, oldest first, each with its item counts and whether the viewer pinned it. Null, an
   * integration session, sees shared lists only, none pinned.
   */
  listSummaries(familyId: string, viewerId: string | null): ShoppingListSummary[];
  /** The list whoever owns it; the caller decides who may see it. */
  findList(familyId: string, listId: string): ShoppingList | undefined;
  /** How many of the list's items are not bought yet, and how many are bought. */
  itemCounts(familyId: string, listId: string): ShoppingItemCounts;
  addList(list: ShoppingList): void;
  /** Saves the list's name, visibility, `archivedAt` and `updatedAt`. */
  updateList(list: ShoppingList): void;
  /** Deletes the list for good, with its items and every member's pin on it. */
  deleteList(familyId: string, listId: string): void;

  /** Whether the member pinned the list. */
  isPinned(familyId: string, listId: string, memberId: string): boolean;
  /** Pins the list for the member; a list pinned already keeps its first pin. */
  pin(familyId: string, listId: string, memberId: string, at: Date): void;
  /** Unpins the list for the member; a list not pinned stays as it is. */
  unpin(familyId: string, listId: string, memberId: string): void;

  /** The list's items, in no particular order. */
  itemsOf(familyId: string, listId: string): ShoppingItem[];
  findItem(familyId: string, itemId: string): ShoppingItem | undefined;
  addItem(item: ShoppingItem): void;
  /** Saves who bought the item and when, whether it counted in the history, and its `updatedAt`. */
  updatePurchase(item: ShoppingItem): void;
  /** Saves the item's name, quantity, unit, category and note, and its `updatedAt`. */
  updateFields(item: ShoppingItem): void;
  /** Deletes the item for good; an item not of the family is left. */
  deleteItem(familyId: string, itemId: string): void;
  /**
   * Deletes the list's bought items for good, and says how many: only those of `itemIds` when given,
   * every one otherwise. An id not of a bought item on the list is left.
   */
  deleteBoughtItems(familyId: string, listId: string, itemIds?: readonly string[]): number;

  /** The family's stored category order, as saved; undefined when it has none (the default). */
  categoryOrder(familyId: string): readonly string[] | undefined;
  /** Saves the family's category order, replacing any before it. */
  saveCategoryOrder(familyId: string, categories: readonly string[], at: Date): void;
}
