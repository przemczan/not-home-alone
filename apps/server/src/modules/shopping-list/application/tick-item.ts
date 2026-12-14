import { randomUUID } from "node:crypto";
import { historyCutoff, recordPurchase } from "../domain/history.ts";
import { historyKey } from "../domain/names.ts";
import { tick, type ShoppingItem } from "../domain/shopping-item.ts";
import { checkNotArchived } from "../domain/shopping-list.ts";
import type { AppliedChanges } from "../ports/applied-changes.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingHistoryRepository } from "../ports/shopping-history-repository.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { isRepeat, rememberApplied } from "./applied-change.ts";
import { visibleItem } from "./visible-list.ts";

/**
 * Ticks an item as bought by the member. Ticking an item bought already changes nothing and tells
 * no one, so a second tick from a slow phone keeps the first buyer. A tick on a shared list adds
 * the item to the family's history, each item counted once; a private list's never do
 * (docs/shopping-list/decisions/0003-history-and-favourites.md). A tick sent again with the same
 * change id applies nothing and answers the item as it is now.
 */
export class TickItem {
  readonly #lists: ShoppingListRepository;
  readonly #history: ShoppingHistoryRepository;
  readonly #applied: AppliedChanges;
  readonly #transactions: TransactionRunner;
  readonly #changes: ShoppingListChanges;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly lists: ShoppingListRepository;
    readonly history: ShoppingHistoryRepository;
    readonly applied: AppliedChanges;
    readonly transactions: TransactionRunner;
    readonly changes: ShoppingListChanges;
    readonly clock: Clock;
  }) {
    this.#lists = dependencies.lists;
    this.#history = dependencies.history;
    this.#applied = dependencies.applied;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
    this.#clock = dependencies.clock;
  }

  /**
   * Throws `ShoppingItemNotFound` for an item the member doesn't see, `ShoppingListArchived` on an
   * archived list, unless the tick is a repeat of the member's change `changeId`.
   */
  execute(actor: Actor, itemId: string, changeId?: string): ShoppingItem {
    const { list, item, changed } = this.#transactions.run(() => {
      const found = visibleItem(this.#lists, actor, itemId);
      if (isRepeat(this.#applied, actor, changeId)) return { ...found, changed: false };
      checkNotArchived(found.list);
      const now = this.#clock.now();
      rememberApplied(this.#applied, actor, changeId, now);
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
