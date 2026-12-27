import { inShoppingOrder, type ShoppingItem } from "../domain/shopping-item.ts";
import { itemCountsOf, type ShoppingListSummary } from "../domain/shopping-list.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { Viewer } from "./actor.ts";
import { visibleList } from "./visible-list.ts";

export interface ListWithItems {
  readonly summary: ShoppingListSummary;
  /**
   * Unbought first, by the family's category order, then oldest added first; then bought, last
   * bought first.
   */
  readonly items: readonly ShoppingItem[];
}

/**
 * A list with its items, in the order the list shows them, and the member's own pin; an integration
 * session has none.
 */
export class GetList {
  readonly #lists: ShoppingListRepository;

  constructor(lists: ShoppingListRepository) {
    this.#lists = lists;
  }

  /** Throws `ShoppingListNotFound` for a list the viewer doesn't see. */
  execute(viewer: Viewer, listId: string): ListWithItems {
    const list = visibleList(this.#lists, viewer, listId);
    const items = this.#lists.itemsOf(viewer.familyId, listId);
    const pinned =
      viewer.memberId !== null && this.#lists.isPinned(viewer.familyId, listId, viewer.memberId);
    const categoryOrder = this.#lists.categoryOrder(viewer.familyId);
    return {
      summary: { list, ...itemCountsOf(items), pinned },
      items: inShoppingOrder(items, categoryOrder),
    };
  }
}
