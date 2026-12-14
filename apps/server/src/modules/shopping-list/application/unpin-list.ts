import type { ShoppingListSummary } from "../domain/shopping-list.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { summaryOf, visibleList } from "./visible-list.ts";

/**
 * Unpins a list for the member; view is enough. It tells no one, and unpinning a list not pinned
 * keeps it as it is.
 */
export class UnpinList {
  readonly #lists: ShoppingListRepository;
  readonly #transactions: TransactionRunner;

  constructor(dependencies: {
    readonly lists: ShoppingListRepository;
    readonly transactions: TransactionRunner;
  }) {
    this.#lists = dependencies.lists;
    this.#transactions = dependencies.transactions;
  }

  /** Throws `ShoppingListNotFound` for a list the member doesn't see. */
  execute(actor: Actor, listId: string): ShoppingListSummary {
    return this.#transactions.run(() => {
      const list = visibleList(this.#lists, actor, listId);
      this.#lists.unpin(actor.familyId, listId, actor.memberId);
      return summaryOf(this.#lists, actor, list);
    });
  }
}
