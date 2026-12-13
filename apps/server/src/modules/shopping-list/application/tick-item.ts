import { randomUUID } from "node:crypto";
import { historyCutoff, recordPurchase } from "../domain/history.ts";
import { historyKey } from "../domain/names.ts";
import { tick, type ShoppingItem } from "../domain/shopping-item.ts";
import { checkNotArchived } from "../domain/shopping-list.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingHistoryRepository } from "../ports/shopping-history-repository.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { visibleItem } from "./visible-list.ts";

/**
 * Ticks an item as bought by the member. Ticking an item bought already changes nothing and tells
 * no one, so a second tick from a slow phone keeps the first buyer. A tick on a shared list adds
 * the item to the family's history, each item counted once; a private list's never do
 * (docs/shopping-list/decisions/0003-history-and-favourites.md).
 */
export class TickItem {
  readonly #lists: ShoppingListRepository;
  readonly #history: ShoppingHistoryRepository;
  readonly #transactions: TransactionRunner;
  readonly #changes: ShoppingListChanges;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly lists: ShoppingListRepository;
    readonly history: ShoppingHistoryRepository;
    readonly transactions: TransactionRunner;
    readonly changes: ShoppingListChanges;
    readonly clock: Clock;
  }) {
    this.#lists = dependencies.lists;
    this.#history = dependencies.history;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
    this.#clock = dependencies.clock;
  }

  /**
   * Throws `ShoppingItemNotFound` for an item the member doesn't see, `ShoppingListArchived` on an
   * archived list.
   */
  execute(actor: Actor, itemId: string): ShoppingItem {
    const { list, item, changed } = this.#transactions.run(() => {
      const found = visibleItem(this.#lists, actor, itemId);
      checkNotArchived(found.list);
      const now = this.#clock.now();
      const change = tick(found.item, actor.memberId, now);
      if (!change.changed) return { ...change, list: found.list };
      const ticked =
        found.list.visibility === "shared" ? this.#recordPurchase(change.item, now) : change.item;
      this.#lists.updatePurchase(ticked);
      return { item: ticked, changed: true, list: found.list };
    });
    if (changed) this.#changes.itemTicked(list, item.id);
    return item;
  }

  /** Adds the ticked item to its history entry, dropping expired entries first; the item as counted. */
  #recordPurchase(item: ShoppingItem, boughtAt: Date): ShoppingItem {
    this.#history.removeBoughtBefore(item.familyId, historyCutoff(boughtAt));
    const entry = this.#history.findEntry(item.familyId, historyKey(item.name));
    this.#history.saveEntry(
      recordPurchase(entry, item, boughtAt, item.countedInHistory, randomUUID()),
    );
    return { ...item, countedInHistory: true };
  }
}
