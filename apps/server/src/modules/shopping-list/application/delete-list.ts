import { ListDeleteNotAllowed } from "../domain/errors.ts";
import { mayDeleteList } from "../domain/shopping-list.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { visibleList } from "./visible-list.ts";

/**
 * Deletes a list for good, with its items and every member's pin on it, archived or not. The route
 * needs edit; the list's owner, a Parent or an admin may then delete it (docs/shopping-list/spec.md,
 * Who may do what).
 */
export class DeleteList {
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
   * Throws `ShoppingListNotFound` for a list the member doesn't see, deleted already included, and
   * `ListDeleteNotAllowed` for a member who may not delete it.
   */
  execute(actor: Actor, listId: string): void {
    const deleted = this.#transactions.run(() => {
      const list = visibleList(this.#lists, actor, listId);
      if (!mayDeleteList(list, actor)) throw new ListDeleteNotAllowed();
      this.#lists.deleteList(actor.familyId, listId);
      return list;
    });
    this.#changes.listDeleted(deleted);
  }
}
