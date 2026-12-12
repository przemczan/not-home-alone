import { randomUUID } from "node:crypto";
import { ShoppingListNotFound } from "../domain/errors.ts";
import { newItem, type ShoppingItem } from "../domain/shopping-item.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/** Adds an item to a list by its name, as added by the member; a name already on the list is fine. */
export class AddItem {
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
  execute(actor: Actor, listId: string, name: string): ShoppingItem {
    const item = this.#transactions.run(() => {
      if (this.#lists.findList(actor.familyId, listId) === undefined) {
        throw new ShoppingListNotFound();
      }
      const added = newItem({
        id: randomUUID(),
        familyId: actor.familyId,
        listId,
        name,
        addedBy: actor.memberId,
        at: this.#clock.now(),
      });
      this.#lists.addItem(added);
      return added;
    });
    this.#changes.itemAdded(listId, item.id);
    return item;
  }
}
