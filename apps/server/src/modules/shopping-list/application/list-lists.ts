import type { ShoppingListSummary } from "../domain/shopping-list.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { Viewer } from "./actor.ts";

/**
 * The family's lists the viewer sees, archived ones included, oldest first, each with how many
 * items are left to buy and whether the viewer pinned it.
 */
export class ListLists {
  readonly #lists: ShoppingListRepository;

  constructor(lists: ShoppingListRepository) {
    this.#lists = lists;
  }

  execute(viewer: Viewer): ShoppingListSummary[] {
    return this.#lists.listSummaries(viewer.familyId, viewer.memberId);
  }
}
