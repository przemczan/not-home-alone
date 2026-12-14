import { quickAddNames } from "../domain/names.ts";
import type { ShoppingItem } from "../domain/shopping-item.ts";
import type { ShoppingList } from "../domain/shopping-list.ts";
import type { AppliedChanges } from "../ports/applied-changes.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { addItemTo, earlierAdd, openList } from "./add-item.ts";

/** A name to quick add, with the item's id when the member's device made one. */
export interface QuickAddEntry {
  readonly name: string;
  readonly id?: string | undefined;
}

/**
 * Quick add: adds several items to a list by name at once, as added by the member, each with the
 * defaults. Empty names and repeats within the batch (trimmed, whatever the case) are dropped; the
 * rest are added together or not at all, each telling open screens as a single add does. A name
 * with an id an earlier add made answers that item, as a single add does, and adds nothing.
 */
export class AddItems {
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
   * The items added or added before, in the order given. Throws `ShoppingListNotFound` for a list
   * the member doesn't see, `ShoppingListArchived` for an archived one, `InvalidName` when no name
   * is left or one is too long, `ShoppingItemNotFound` for an earlier add whose item the member no
   * longer sees.
   */
  execute(actor: Actor, listId: string, entries: readonly QuickAddEntry[]): ShoppingItem[] {
    const { list, items, added } = this.#transactions.run(() => {
      const at = this.#clock.now();
      // Checked once a name is new: a batch sent again answers its items as they are now, as a
      // single add does, wherever their list is.
      let found: ShoppingList | undefined;
      const answered: ShoppingItem[] = [];
      const made: ShoppingItem[] = [];
      for (const entry of quickAddNames(entries)) {
        const earlier =
          entry.id === undefined
            ? undefined
            : earlierAdd(this.#lists, this.#applied, actor, entry.id);
        if (earlier !== undefined) {
          answered.push(earlier);
          continue;
        }
        found ??= openList(this.#lists, actor, listId);
        const item = addItemTo(
          this.#lists,
          this.#applied,
          actor,
          found.id,
          { name: entry.name },
          at,
          entry.id,
        );
        answered.push(item);
        made.push(item);
      }
      return { list: found, items: answered, added: made };
    });
    if (list !== undefined) for (const item of added) this.#changes.itemAdded(list, item.id);
    return items;
  }
}
