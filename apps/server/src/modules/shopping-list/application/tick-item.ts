import { ShoppingItemNotFound } from "../domain/errors.ts";
import { tick, type ShoppingItem } from "../domain/shopping-item.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/**
 * Ticks an item as bought by the member. Ticking an item bought already changes nothing and tells
 * no one, so a second tick from a slow phone keeps the first buyer.
 */
export class TickItem {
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
      const change = tick(found, actor.memberId, this.#clock.now());
      if (change.changed) this.#lists.updatePurchase(change.item);
      return change;
    });
    if (changed) this.#changes.itemTicked(item.listId, item.id);
    return item;
  }
}
