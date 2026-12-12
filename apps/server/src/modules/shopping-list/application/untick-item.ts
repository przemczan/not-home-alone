import { ShoppingItemNotFound } from "../domain/errors.ts";
import { untick, type ShoppingItem } from "../domain/shopping-item.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/**
 * Unticks an item, clearing who bought it and when. Unticking an unticked item changes nothing
 * and tells no one.
 */
export class UntickItem {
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

  /** Throws `ShoppingItemNotFound` for an item that isn't the family's. */
  execute(actor: Actor, itemId: string): ShoppingItem {
    const { item, changed } = this.#transactions.run(() => {
      const found = this.#lists.findItem(actor.familyId, itemId);
      if (found === undefined) throw new ShoppingItemNotFound();
      const change = untick(found, this.#clock.now());
      if (change.changed) this.#lists.updatePurchase(change.item);
      return change;
    });
    if (changed) this.#changes.itemUnticked(item.listId, item.id);
    return item;
  }
}
