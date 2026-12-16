import type { ShoppingList } from "@nothomealone/contracts";

/**
 * The lists the Today card shows: those with something left to buy that aren't archived, the ones
 * the member pinned first. The server's order (oldest first) holds within each group, which the
 * stable sort keeps, as the lists screen does.
 */
export function listsToBuy(lists: readonly ShoppingList[]): readonly ShoppingList[] {
  return lists
    .filter((list) => list.archivedAt === null && list.openItemCount > 0)
    .toSorted((a, b) => Number(b.pinned) - Number(a.pinned));
}
