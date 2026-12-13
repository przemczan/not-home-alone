import { ItemDeleteNotAllowed, ShoppingItemNotFound } from "../domain/errors.ts";
import { mayDelete } from "../domain/shopping-item.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/**
 * Deletes an item for good. The route needs edit; the item's owner, a Parent or an admin may then
 * delete it (docs/shopping-list/spec.md, Who may do what).
 */
export class DeleteItem {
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
   * Throws `ShoppingItemNotFound` for an item that isn't the family's, deleted already included,
   * and `ItemDeleteNotAllowed` for a member who may not delete it.
   */
  execute(actor: Actor, itemId: string): void {
    const deleted = this.#transactions.run(() => {
      const found = this.#lists.findItem(actor.familyId, itemId);
      if (found === undefined) throw new ShoppingItemNotFound();
      if (!mayDelete(found, actor)) throw new ItemDeleteNotAllowed();
      this.#lists.deleteItem(actor.familyId, itemId);
      return found;
    });
    this.#changes.itemDeleted(deleted.listId, deleted.id);
  }
}
