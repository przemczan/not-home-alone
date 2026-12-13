import { randomUUID } from "node:crypto";
import { ShoppingListNotFound } from "../domain/errors.ts";
import { newItem, type NewItemFields, type ShoppingItem } from "../domain/shopping-item.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/**
 * Adds an item to a list, as added by the member; the fields left out take their defaults, and a
 * name already on the list is fine.
 */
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

  /**
   * Throws `ShoppingListNotFound` for a list that isn't the family's, `InvalidName` for a bad name,
   * `InvalidItemField` for a bad quantity, unit, category or note.
   */
  execute(actor: Actor, listId: string, fields: NewItemFields): ShoppingItem {
    const item = this.#transactions.run(() => {
      if (this.#lists.findList(actor.familyId, listId) === undefined) {
        throw new ShoppingListNotFound();
      }
      return addItemTo(this.#lists, actor, listId, fields, this.#clock.now());
    });
    this.#changes.itemAdded(listId, item.id);
    return item;
  }
}

/**
 * Makes and saves one item on a list known to be the family's, inside the caller's transaction:
 * the one path both a single add and a quick add take.
 */
export function addItemTo(
  lists: ShoppingListRepository,
  actor: Actor,
  listId: string,
  fields: NewItemFields,
  at: Date,
): ShoppingItem {
  const added = newItem({
    ...fields,
    id: randomUUID(),
    familyId: actor.familyId,
    listId,
    addedBy: actor.memberId,
    at,
  });
  lists.addItem(added);
  return added;
}
