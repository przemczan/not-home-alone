import type { ShoppingListSummary } from "../domain/shopping-list.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { summaryOf, visibleList } from "./visible-list.ts";

/**
 * Pins a list for the member alone; view is enough, and an archived list may be pinned. A pin is
 * the member's own, so it tells no one, and pinning a pinned list keeps it as it is.
 */
export class PinList {
  readonly #lists: ShoppingListRepository;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly lists: ShoppingListRepository;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
  }) {
    this.#lists = dependencies.lists;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
  }

  /** Throws `ShoppingListNotFound` for a list the member doesn't see. */
  execute(actor: Actor, listId: string): ShoppingListSummary {
    return this.#transactions.run(() => {
      const list = visibleList(this.#lists, actor, listId);
      this.#lists.pin(actor.familyId, listId, actor.memberId, this.#clock.now());
      return summaryOf(this.#lists, actor, list);
    });
  }
}
