import { archived, type ShoppingListSummary } from "../domain/shopping-list.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { summaryOf, visibleList } from "./visible-list.ts";

/**
 * Archives a list, making its items and name read-only until it is restored; any member with edit
 * who sees it may. Archiving an archived list changes nothing and tells no one.
 */
export class ArchiveList {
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
      const after = archived(list, this.#clock.now());
      if (after !== list) this.#lists.updateList(after);
      return { summary: summaryOf(this.#lists, actor, after), changed: after !== list };
    });
    if (changed) this.#changes.listArchived(summary.list);
    return summary;
  }
}
