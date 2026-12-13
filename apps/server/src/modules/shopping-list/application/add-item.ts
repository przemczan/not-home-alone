import { randomUUID } from "node:crypto";
import { newItem, type NewItemFields, type ShoppingItem } from "../domain/shopping-item.ts";
import { checkNotArchived, type ShoppingList } from "../domain/shopping-list.ts";
import type { AppliedChanges } from "../ports/applied-changes.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingListChanges } from "../ports/shopping-list-changes.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { isRepeat, rememberApplied } from "./applied-change.ts";
import { visibleItem, visibleList } from "./visible-list.ts";

/**
 * Adds an item to a list, as added by the member; the fields left out take their defaults, and a
 * name already on the list is fine: items are never merged by name
 * (docs/live-updates/decisions/0008-shopping-list-offline-merge.md). An item id made by the
 * member's device makes a repeated add safe: see {@link earlierAdd}.
 */
export class AddItem {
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
   * The item added, or the earlier one of `itemId`. Throws `ShoppingListNotFound` for a list the
   * member doesn't see, `ShoppingListArchived` for an archived one, `InvalidName` for a bad name,
   * `InvalidItemField` for a bad quantity, unit, category or note, and `ShoppingItemNotFound` for
   * an earlier add of `itemId` whose item the member no longer sees.
   */
  execute(actor: Actor, listId: string, fields: NewItemFields, itemId?: string): ShoppingItem {
    const { list, item } = this.#transactions.run(() => {
      const earlier =
        itemId === undefined ? undefined : earlierAdd(this.#lists, this.#applied, actor, itemId);
      if (earlier !== undefined) return { list: undefined, item: earlier };
      const found = openList(this.#lists, actor, listId);
      return {
        list: found,
        item: addItemTo(
          this.#lists,
          this.#applied,
          actor,
          found.id,
          fields,
          this.#clock.now(),
          itemId,
        ),
      };
    });
    if (list !== undefined) this.#changes.itemAdded(list, item.id);
    return item;
  }
}

/** The list, if the member sees it and it takes new items; throws as {@link AddItem} says. */
export function openList(
  lists: ShoppingListRepository,
  actor: Actor,
  listId: string,
): ShoppingList {
  const list = visibleList(lists, actor, listId);
  checkNotArchived(list);
  return list;
}

/**
 * The item an add with this device-made id already made, as it is now, so a repeat adds nothing;
 * undefined when the id is new. An id the member added before whose item was deleted since throws
 * `ShoppingItemNotFound` rather than make it again, as does an item the member no longer sees.
 */
export function earlierAdd(
  lists: ShoppingListRepository,
  applied: AppliedChanges,
  actor: Actor,
  itemId: string,
): ShoppingItem | undefined {
  if (lists.findItem(actor.familyId, itemId) === undefined && !isRepeat(applied, actor, itemId)) {
    return undefined;
  }
  return visibleItem(lists, actor, itemId).item;
}

/**
 * Makes and saves one item on a list the member sees and may change, inside the caller's
 * transaction: the one path both a single add and a quick add take. An id made by the member's
 * device is kept, and remembered as applied; otherwise the item gets a new one.
 */
export function addItemTo(
  lists: ShoppingListRepository,
  applied: AppliedChanges,
  actor: Actor,
  listId: string,
  fields: NewItemFields,
  at: Date,
  itemId?: string,
): ShoppingItem {
  const added = newItem({
    ...fields,
    id: itemId ?? randomUUID(),
    familyId: actor.familyId,
    listId,
    addedBy: actor.memberId,
    at,
  });
  lists.addItem(added);
  rememberApplied(applied, actor, itemId, at);
  return added;
}
