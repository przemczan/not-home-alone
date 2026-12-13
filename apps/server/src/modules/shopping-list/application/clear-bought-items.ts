import { checkNotArchived } from "../domain/shopping-list.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { visibleList } from "./visible-list.ts";

/**
 * Clears every bought item from a list for good, other members' items included: any member with
 * edit may, a departure from the delete default (docs/shopping-list/decisions/0004-ticking-off-and-clearing.md).
 * Clearing none tells no one.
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
   * How many items were cleared. Throws `ShoppingListNotFound` for a list the member doesn't see,
   * `ShoppingListArchived` for an archived one.
   */
  execute(actor: Actor, listId: string): number {
    const { list, clearedCount } = this.#transactions.run(() => {
      const found = visibleList(this.#lists, actor, listId);
      checkNotArchived(found);
      return { list: found, clearedCount: this.#lists.deleteBoughtItems(actor.familyId, listId) };
    });
    if (clearedCount > 0) this.#changes.boughtItemsCleared(list);
    return clearedCount;
  }
}
