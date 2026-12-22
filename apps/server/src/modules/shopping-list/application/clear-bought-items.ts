import { checkNotArchived } from "../domain/shopping-list.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { visibleList } from "./visible-list.ts";

/**
 * Clears bought items from a list for good, other members' items included: any member with edit
 * may, a departure from the delete default (docs/shopping-list/decisions/0004-ticking-off-and-clearing.md).
 * Only the items the member chose are cleared, so one ticked off meanwhile stays; an app released
 * before it named them clears every bought item. Clearing none tells no one.
 */
export class ClearBoughtItems {
  readonly #lists: ShoppingListRepository;
  readonly #transactions: TransactionRunner;
  readonly #changes: ShoppingListChanges;

  constructor(dependencies: {
    readonly lists: ShoppingListRepository;
    readonly transactions: TransactionRunner;
    readonly changes: ShoppingListChanges;
  }) {
    this.#lists = dependencies.lists;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
  }

  /**
   * How many items were cleared: those of `itemIds` still bought on the list, or every bought item
   * when left out. Throws `ShoppingListNotFound` for a list the member doesn't see,
   * `ShoppingListArchived` for an archived one.
   */
  execute(actor: Actor, listId: string, itemIds?: readonly string[]): number {
    const { list, clearedCount } = this.#transactions.run(() => {
      const found = visibleList(this.#lists, actor, listId);
      checkNotArchived(found);
      return {
        list: found,
        clearedCount: this.#lists.deleteBoughtItems(actor.familyId, listId, itemIds),
      };
    });
    if (clearedCount > 0) this.#changes.boughtItemsCleared(list);
    return clearedCount;
  }
}
