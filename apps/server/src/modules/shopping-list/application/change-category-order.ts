import { completed, reordered } from "../domain/category-order.ts";
import type { CategoryKey } from "../domain/item-fields.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/**
 * Changes the family's category order, which every list groups its unbought items by; any member
 * with edit may. An order that reads the same as before saves nothing and tells no one.
 */
export class ChangeCategoryOrder {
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

  /** The order as it is now, every key once. Throws `InvalidCategoryOrder` for an unknown or repeated key. */
  execute(actor: Actor, categories: readonly string[]): CategoryKey[] {
    const order = reordered(categories);
    const { now, changed } = this.#transactions.run(() => {
      const before = completed(this.#lists.categoryOrder(actor.familyId));
      const after = completed(order);
      if (after.every((key, index) => key === before[index])) {
        return { now: after, changed: false };
      }
      this.#lists.saveCategoryOrder(actor.familyId, order, this.#clock.now());
      return { now: after, changed: true };
    });
    if (changed) this.#changes.categoryOrderChanged();
    return now;
  }
}
