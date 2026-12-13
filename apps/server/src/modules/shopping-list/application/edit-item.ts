import { ShoppingItemNotFound } from "../domain/errors.ts";
import { edited, type ItemChanges, type ShoppingItem } from "../domain/shopping-item.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/**
 * Changes an item's fields, each on its own; any member with edit may. A change that leaves every
 * field as it was saves nothing and tells no one.
 */
export class EditItem {
  readonly #lists: ShoppingListRepository;
  readonly #transactions: TransactionRunner;
  readonly #changes: ShoppingListChanges;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly lists: ShoppingListRepository;
    readonly transactions: TransactionRunner;
    readonly changes: ShoppingListChanges;
    readonly clock: Clock;
  }) {
    this.#lists = dependencies.lists;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
    this.#clock = dependencies.clock;
  }

  /**
   * Throws `ShoppingItemNotFound` for an item that isn't the family's, `InvalidName` or
   * `InvalidItemField` for a field its rules refuse.
   */
  execute(actor: Actor, itemId: string, changes: ItemChanges): ShoppingItem {
    const { item, changed } = this.#transactions.run(() => {
      const found = this.#lists.findItem(actor.familyId, itemId);
      if (found === undefined) throw new ShoppingItemNotFound();
      const change = edited(found, changes, this.#clock.now());
      if (change.changed) this.#lists.updateFields(change.item);
      return change;
    });
    if (changed) this.#changes.itemChanged(item.listId, item.id);
    return item;
  }
}
