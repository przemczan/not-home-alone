import { tick, type ShoppingItem } from "../domain/shopping-item.ts";
import { checkNotArchived } from "../domain/shopping-list.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { visibleItem } from "./visible-list.ts";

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

  /**
   * Throws `ShoppingItemNotFound` for an item the member doesn't see, `ShoppingListArchived` on an
   * archived list.
   */
  execute(actor: Actor, itemId: string): ShoppingItem {
    const { list, item, changed } = this.#transactions.run(() => {
      const found = visibleItem(this.#lists, actor, itemId);
      checkNotArchived(found.list);
      const change = tick(found.item, actor.memberId, this.#clock.now());
      if (change.changed) this.#lists.updatePurchase(change.item);
      // The item history, a later part, records the purchase here, on a change only. It must skip a
      // private list, whose items stay out of the family's history: `found.list.visibility` says.
      return { ...change, list: found.list };
    });
    if (changed) this.#changes.itemTicked(list, item.id);
    return item;
  }
}
