import { ShoppingListNotFound } from "../domain/errors.ts";
import { quickAddNames } from "../domain/names.ts";
import type { ShoppingItem } from "../domain/shopping-item.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { addItemTo } from "./add-item.ts";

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
   * The items added, in the order given. Throws `ShoppingListNotFound` for a list that isn't the
   * family's, `InvalidName` when no name is left or one is too long.
   */
  execute(actor: Actor, listId: string, names: readonly string[]): ShoppingItem[] {
    const items = this.#transactions.run(() => {
      if (this.#lists.findList(actor.familyId, listId) === undefined) {
        throw new ShoppingListNotFound();
      }
      const at = this.#clock.now();
      return quickAddNames(names).map((name) =>
        addItemTo(this.#lists, actor, listId, { name }, at),
      );
    });
    for (const item of items) this.#changes.itemAdded(listId, item.id);
    return items;
  }
}
