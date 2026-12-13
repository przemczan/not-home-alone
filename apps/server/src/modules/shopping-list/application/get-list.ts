import { inShoppingOrder, type ShoppingItem } from "../domain/shopping-item.ts";
import type { ShoppingListSummary } from "../domain/shopping-list.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { Actor } from "./actor.ts";
import { visibleList } from "./visible-list.ts";

export interface ListWithItems {
  readonly summary: ShoppingListSummary;
  /**
   * Unbought first, by the family's category order, then oldest added first; then bought, last
   * bought first.
   */
  readonly items: readonly ShoppingItem[];
}

/** A list with its items, in the order the list shows them, and the member's own pin. */
export class GetList {
  readonly #lists: ShoppingListRepository;

  constructor(lists: ShoppingListRepository) {
    this.#lists = lists;
  }

  /** Throws `ShoppingListNotFound` for a list the member doesn't see. */
  execute(actor: Actor, listId: string): ListWithItems {
    const list = visibleList(this.#lists, actor, listId);
    const items = this.#lists.itemsOf(actor.familyId, listId);
    const openItemCount = items.filter((item) => item.bought === null).length;
    const pinned = this.#lists.isPinned(actor.familyId, listId, actor.memberId);
    const categoryOrder = this.#lists.categoryOrder(actor.familyId);
    return {
      summary: { list, openItemCount, pinned },
      items: inShoppingOrder(items, categoryOrder),
    };
  }
}
