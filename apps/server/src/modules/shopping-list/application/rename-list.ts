import { ShoppingListNotFound } from "../domain/errors.ts";
import { renamed, type ShoppingListSummary } from "../domain/shopping-list.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/** Renames a list; any member with edit may, as every list is shared for now. */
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

  /** Throws `ShoppingListNotFound` for a list that isn't the family's, `InvalidName` for a bad name. */
  execute(actor: Actor, listId: string, name: string): ShoppingListSummary {
    const summary = this.#transactions.run(() => {
      const list = this.#lists.findList(actor.familyId, listId);
      if (list === undefined) throw new ShoppingListNotFound();
      const changed = renamed(list, name, this.#clock.now());
      this.#lists.updateList(changed);
      return { list: changed, openItemCount: this.#lists.openItemCount(actor.familyId, listId) };
    });
    this.#changes.listRenamed(listId);
    return summary;
  }
}
