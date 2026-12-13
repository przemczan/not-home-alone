/**
 * Tells open screens what changed, by ids only, so they fetch what they show again. Called after
 * the change has committed, never for a change that didn't happen.
 */
export interface ShoppingListChanges {
  listCreated(listId: string): void;
  listRenamed(listId: string): void;
  itemAdded(listId: string, itemId: string): void;
  itemTicked(listId: string, itemId: string): void;
  itemUnticked(listId: string, itemId: string): void;
  itemChanged(listId: string, itemId: string): void;
  itemDeleted(listId: string, itemId: string): void;
  boughtItemsCleared(listId: string): void;
  categoryOrderChanged(): void;
}
