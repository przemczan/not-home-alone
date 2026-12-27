import type { ShoppingList } from "../domain/shopping-list.ts";

/** The list a change happened on, as much of it as says who hears of the change. */
export type ChangedList = Pick<ShoppingList, "id" | "visibility" | "ownerId">;

/**
 * Tells open screens what changed, by ids only, so they fetch what they show again. Called in the
 * change's transaction or after it, sent once it commits, never for a change that didn't happen. A
 * private list's changes, its items' included, reach its owner alone
 * (docs/live-updates/decisions/0004-shopping-list-sharing-events.md).
 */
export interface ShoppingListChanges {
  listCreated(list: ChangedList): void;
  listRenamed(list: ChangedList): void;
  /** A private list was shared, so it reaches everyone with view from now on. */
  listShown(list: ChangedList): void;
  listArchived(list: ChangedList): void;
  listRestored(list: ChangedList): void;
  listDeleted(list: ChangedList): void;
  itemAdded(list: ChangedList, itemId: string): void;
  itemTicked(list: ChangedList, itemId: string): void;
  itemUnticked(list: ChangedList, itemId: string): void;
  itemChanged(list: ChangedList, itemId: string): void;
  itemDeleted(list: ChangedList, itemId: string): void;
  boughtItemsCleared(list: ChangedList): void;
  categoryOrderChanged(): void;
}
