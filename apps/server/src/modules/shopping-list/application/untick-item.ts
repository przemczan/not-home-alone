import { untick, type ShoppingItem } from "../domain/shopping-item.ts";
import { checkNotArchived } from "../domain/shopping-list.ts";
import type { AppliedChanges } from "../ports/applied-changes.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { isRepeat, rememberApplied } from "./applied-change.ts";
import { visibleItem } from "./visible-list.ts";

/**
 * Unticks an item, clearing who bought it and when, whoever ticked it: the change received last
 * wins (docs/live-updates/decisions/0008-shopping-list-offline-merge.md). Unticking an unticked
 * item changes nothing and tells no one; an untick sent again with the same change id applies
 * nothing and answers the item as it is now.
 */
export class UntickItem {
  readonly #lists: ShoppingListRepository;
  readonly #applied: AppliedChanges;
  readonly #transactions: TransactionRunner;
  readonly #changes: ShoppingListChanges;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly lists: ShoppingListRepository;
    readonly applied: AppliedChanges;
    readonly transactions: TransactionRunner;
    readonly changes: ShoppingListChanges;
    readonly clock: Clock;
  }) {
    this.#lists = dependencies.lists;
    this.#applied = dependencies.applied;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
    this.#clock = dependencies.clock;
  }

  /**
   * Throws `ShoppingItemNotFound` for an item the member doesn't see, `ShoppingListArchived` on an
   * archived list, unless the untick is a repeat of the member's change `changeId`.
   */
  execute(actor: Actor, itemId: string, changeId?: string): ShoppingItem {
    const { list, item, changed } = this.#transactions.run(() => {
      const found = visibleItem(this.#lists, actor, itemId);
      if (isRepeat(this.#applied, actor, changeId)) return { ...found, changed: false };
      checkNotArchived(found.list);
      const now = this.#clock.now();
      rememberApplied(this.#applied, actor, changeId, now);
      const change = untick(found.item, now);
      if (change.changed) this.#lists.updatePurchase(change.item);
      return { ...change, list: found.list };
    });
    if (changed) this.#changes.itemUnticked(list, item.id);
    return item;
  }
}
