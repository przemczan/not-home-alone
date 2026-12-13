import { edited, type ItemChanges, type ShoppingItem } from "../domain/shopping-item.ts";
import { checkNotArchived } from "../domain/shopping-list.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { visibleItem } from "./visible-list.ts";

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
   * Throws `ShoppingItemNotFound` for an item the member doesn't see, `ShoppingListArchived` on an
   * archived list, `InvalidName` or `InvalidItemField` for a field its rules refuse.
   */
  execute(actor: Actor, itemId: string, changes: ItemChanges): ShoppingItem {
    const { list, item, changed } = this.#transactions.run(() => {
      const found = visibleItem(this.#lists, actor, itemId);
      checkNotArchived(found.list);
      const change = edited(found.item, changes, this.#clock.now());
      if (change.changed) this.#lists.updateFields(change.item);
      return { ...change, list: found.list };
    });
    if (changed) this.#changes.itemChanged(list, item.id);
    return item;
  }
}
