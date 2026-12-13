import { edited, type ItemChanges, type ShoppingItem } from "../domain/shopping-item.ts";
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
 * Changes an item's fields, each on its own; any member with edit may. Only the fields sent change,
 * so the change received last wins per field
 * (docs/live-updates/decisions/0008-shopping-list-offline-merge.md). A change that leaves every
 * field as it was saves nothing and tells no one; one sent again with the same change id applies
 * nothing and answers the item as it is now.
 */
export class EditItem {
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
   * archived list, `InvalidName` or `InvalidItemField` for a field its rules refuse, unless the
   * change is a repeat of the member's change `changeId`.
   */
  execute(actor: Actor, itemId: string, changes: ItemChanges, changeId?: string): ShoppingItem {
    const { list, item, changed } = this.#transactions.run(() => {
      const found = visibleItem(this.#lists, actor, itemId);
      if (isRepeat(this.#applied, actor, changeId)) return { ...found, changed: false };
      checkNotArchived(found.list);
      const now = this.#clock.now();
      const change = edited(found.item, changes, now);
      rememberApplied(this.#applied, actor, changeId, now);
      if (change.changed) this.#lists.updateFields(change.item);
      return { ...change, list: found.list };
    });
    if (changed) this.#changes.itemChanged(list, item.id);
    return item;
  }
}
