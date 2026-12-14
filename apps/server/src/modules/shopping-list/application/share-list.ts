import { NotListOwner } from "../domain/errors.ts";
import { shared, type ShoppingListSummary } from "../domain/shopping-list.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { summaryOf, visibleList } from "./visible-list.ts";

/**
 * Shares a private list with the family; only its owner may. Sharing is one way, so a shared list
 * stays as it is and tells no one (docs/shopping-list/decisions/0001-private-lists.md). An
 * archived list may be shared too.
 */
export class ShareList {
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
   * Throws `ShoppingListNotFound` for a list the member doesn't see, `NotListOwner` for a member
   * who doesn't own it.
   */
  execute(actor: Actor, listId: string): ShoppingListSummary {
    const { summary, changed } = this.#transactions.run(() => {
      const list = visibleList(this.#lists, actor, listId);
      if (list.ownerId !== actor.memberId) throw new NotListOwner();
      const after = shared(list, this.#clock.now());
      if (after !== list) this.#lists.updateList(after);
      return { summary: summaryOf(this.#lists, actor, after), changed: after !== list };
    });
    if (changed) this.#changes.listShown(summary.list);
    return summary;
  }
}
