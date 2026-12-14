import { completed } from "../domain/category-order.ts";
import type { CategoryKey } from "../domain/item-fields.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { Actor } from "./actor.ts";

/** The family's category order, every key once: the stored keys, then those it lacks. */
export class GetCategoryOrder {
  readonly #lists: ShoppingListRepository;

  constructor(lists: ShoppingListRepository) {
    this.#lists = lists;
  }

  execute(actor: Actor): CategoryKey[] {
    return completed(this.#lists.categoryOrder(actor.familyId));
  }
}
