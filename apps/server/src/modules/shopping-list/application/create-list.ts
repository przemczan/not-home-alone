import { randomUUID } from "node:crypto";
import { newList, type ShoppingListSummary, type Visibility } from "../domain/shopping-list.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/**
 * Makes a list, owned by the member who made it: shared, or private to them, which is decided now
 * alone (docs/shopping-list/decisions/0001-private-lists.md).
 */
export class CreateList {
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

  /** Throws `InvalidName` for a name the rules refuse. */
  execute(actor: Actor, name: string, visibility: Visibility): ShoppingListSummary {
    const list = newList({
      id: randomUUID(),
      familyId: actor.familyId,
      name,
      ownerId: actor.memberId,
      visibility,
      at: this.#clock.now(),
    });
    this.#transactions.run(() => this.#lists.addList(list));
    this.#changes.listCreated(list);
    return { list, openItemCount: 0, boughtItemCount: 0, pinned: false };
  }
}
