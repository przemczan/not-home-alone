import { checkNotArchived, renamed, type ShoppingListSummary } from "../domain/shopping-list.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { summaryOf, visibleList } from "./visible-list.ts";

/** Renames a list; any member with edit who sees it may. */
export class RenameList {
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
   * Throws `ShoppingListNotFound` for a list the member doesn't see, `ShoppingListArchived` for an
   * archived one, `InvalidName` for a bad name.
   */
  execute(actor: Actor, listId: string, name: string): ShoppingListSummary {
    const summary = this.#transactions.run(() => {
      const list = visibleList(this.#lists, actor, listId);
      checkNotArchived(list);
      const changed = renamed(list, name, this.#clock.now());
      this.#lists.updateList(changed);
      return summaryOf(this.#lists, actor, changed);
    });
    this.#changes.listRenamed(summary.list);
    return summary;
  }
}
