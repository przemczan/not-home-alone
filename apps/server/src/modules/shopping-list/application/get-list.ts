import { ShoppingListNotFound } from "../domain/errors.ts";
import { inShoppingOrder, type ShoppingItem } from "../domain/shopping-item.ts";
import type { ShoppingListSummary } from "../domain/shopping-list.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { Actor } from "./actor.ts";

export interface ListWithItems {
  readonly summary: ShoppingListSummary;
  /**
   * Unbought first, by the family's category order, then oldest added first; then bought, last
   * bought first.
   */
  readonly items: readonly ShoppingItem[];
}

/** A list with its items, in the order the list shows them. */
export class GetList {
  readonly #lists: ShoppingListRepository;

  constructor(lists: ShoppingListRepository) {
    this.#lists = lists;
  }

  /** Throws `ShoppingListNotFound` for a list that isn't the family's. */
  execute(actor: Actor, listId: string): ListWithItems {
    const list = this.#lists.findList(actor.familyId, listId);
    if (list === undefined) throw new ShoppingListNotFound();
    const items = this.#lists.itemsOf(actor.familyId, listId);
    const openItemCount = items.filter((item) => item.bought === null).length;
    const categoryOrder = this.#lists.categoryOrder(actor.familyId);
    return { summary: { list, openItemCount }, items: inShoppingOrder(items, categoryOrder) };
  }
}
