import { quickAddNames } from "../domain/names.ts";
import type { ShoppingItem } from "../domain/shopping-item.ts";
import { checkNotArchived } from "../domain/shopping-list.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { addItemTo } from "./add-item.ts";
import { visibleList } from "./visible-list.ts";

/**
 * Quick add: adds several items to a list by name at once, as added by the member, each with the
 * defaults. Empty names and repeats within the batch (trimmed, whatever the case) are dropped; the
 * rest are added together or not at all, each telling open screens as a single add does.
 */
export class AddItems {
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
   * The items added, in the order given. Throws `ShoppingListNotFound` for a list the member
   * doesn't see, `ShoppingListArchived` for an archived one, `InvalidName` when no name is left or
   * one is too long.
   */
  execute(actor: Actor, listId: string, names: readonly string[]): ShoppingItem[] {
    const { list, items } = this.#transactions.run(() => {
      const found = visibleList(this.#lists, actor, listId);
      checkNotArchived(found);
      const at = this.#clock.now();
      const added = quickAddNames(names).map((name) =>
        addItemTo(this.#lists, actor, listId, { name }, at),
      );
      return { list: found, items: added };
    });
    for (const item of items) this.#changes.itemAdded(list, item.id);
    return items;
  }
}
