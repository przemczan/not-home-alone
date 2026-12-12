import type { ShoppingListSummary } from "../domain/shopping-list.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { Actor } from "./actor.ts";

/** The family's lists, oldest first, each with how many items are left to buy. */
export class ListLists {
  readonly #lists: ShoppingListRepository;

  constructor(lists: ShoppingListRepository) {
    this.#lists = lists;
  }

  execute(actor: Actor): ShoppingListSummary[] {
    return this.#lists.listSummaries(actor.familyId);
  }
}
