import { historyCutoff } from "../domain/history.ts";
import { rankSuggestions, type Suggestion } from "../domain/suggestions.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingHistoryRepository } from "../ports/shopping-history-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/**
 * The family's suggestions, from its history and favourites, ranked; any member with view reads
 * them, a private list's owner too. Entries not bought for 12 months are dropped first.
 */
export class ListSuggestions {
  readonly #history: ShoppingHistoryRepository;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly history: ShoppingHistoryRepository;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
  }) {
    this.#history = dependencies.history;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
  }

  execute(actor: Actor): Suggestion[] {
    const cutoff = historyCutoff(this.#clock.now());
    return this.#transactions.run(() => {
      this.#history.removeBoughtBefore(actor.familyId, cutoff);
      return rankSuggestions(
        this.#history.entries(actor.familyId, cutoff),
        this.#history.favourites(actor.familyId),
      );
    });
  }
}
