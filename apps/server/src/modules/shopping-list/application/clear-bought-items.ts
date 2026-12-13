import { ShoppingListNotFound } from "../domain/errors.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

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

  /** How many items were cleared. Throws `ShoppingListNotFound` for a list that isn't the family's. */
  execute(actor: Actor, listId: string): number {
    const clearedCount = this.#transactions.run(() => {
      if (this.#lists.findList(actor.familyId, listId) === undefined) {
        throw new ShoppingListNotFound();
      }
      return this.#lists.deleteBoughtItems(actor.familyId, listId);
    });
    if (clearedCount > 0) this.#changes.boughtItemsCleared(listId);
    return clearedCount;
  }
}
