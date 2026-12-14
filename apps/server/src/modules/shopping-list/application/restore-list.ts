import { restored, type ShoppingListSummary } from "../domain/shopping-list.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { summaryOf, visibleList } from "./visible-list.ts";

/**
 * Restores an archived list, so its items and name can change again; any member with edit who sees
 * it may. Restoring a list not archived changes nothing and tells no one.
 */
export class RestoreList {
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

  /** Throws `ShoppingListNotFound` for a list the member doesn't see. */
  execute(actor: Actor, listId: string): ShoppingListSummary {
    const { summary, changed } = this.#transactions.run(() => {
      const list = visibleList(this.#lists, actor, listId);
      const after = restored(list, this.#clock.now());
      if (after !== list) this.#lists.updateList(after);
      return { summary: summaryOf(this.#lists, actor, after), changed: after !== list };
    });
    if (changed) this.#changes.listRestored(summary.list);
    return summary;
  }
}
