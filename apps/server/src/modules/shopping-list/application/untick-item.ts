import { untick, type ShoppingItem } from "../domain/shopping-item.ts";
import { checkNotArchived } from "../domain/shopping-list.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { visibleItem } from "./visible-list.ts";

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

  /**
   * Throws `ShoppingItemNotFound` for an item the member doesn't see, `ShoppingListArchived` on an
   * archived list.
   */
  execute(actor: Actor, itemId: string): ShoppingItem {
    const { list, item, changed } = this.#transactions.run(() => {
      const found = visibleItem(this.#lists, actor, itemId);
      checkNotArchived(found.list);
      const change = untick(found.item, this.#clock.now());
      if (change.changed) this.#lists.updatePurchase(change.item);
      return { ...change, list: found.list };
    });
    if (changed) this.#changes.itemUnticked(list, item.id);
    return item;
  }
}
