import { ItemDeleteNotAllowed } from "../domain/errors.ts";
import { mayDelete } from "../domain/shopping-item.ts";
import { checkNotArchived } from "../domain/shopping-list.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { visibleItem } from "./visible-list.ts";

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
   * Throws `ShoppingItemNotFound` for an item the member doesn't see, deleted already included,
   * `ShoppingListArchived` on an archived list, and `ItemDeleteNotAllowed` for a member who may not
   * delete it.
   */
  execute(actor: Actor, itemId: string): void {
    const list = this.#transactions.run(() => {
      const found = visibleItem(this.#lists, actor, itemId);
      checkNotArchived(found.list);
      if (!mayDelete(found.item, actor)) throw new ItemDeleteNotAllowed();
      this.#lists.deleteItem(actor.familyId, itemId);
      return found.list;
    });
    this.#changes.itemDeleted(list, itemId);
  }
}
