import {
  and,
  asc,
  count,
  eq,
  exists,
  getTableColumns,
  inArray,
  isNotNull,
  or,
  sql,
} from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import {
  DEFAULT_CATEGORY,
  isCategoryKey,
  isUnitKey,
  quantityFromThousandths,
  quantityToThousandths,
} from "../../domain/item-fields.ts";
import type { ShoppingItem } from "../../domain/shopping-item.ts";
import type {
  ShoppingItemCounts,
  ShoppingList,
  ShoppingListSummary,
} from "../../domain/shopping-list.ts";
import type { ShoppingListRepository } from "../../ports/shopping-list-repository.ts";
import {
  shoppingAppliedChanges,
  shoppingCategoryOrder,
  shoppingFavourites,
  shoppingHistory,
  shoppingItems,
  shoppingListPins,
  shoppingLists,
} from "./schema.ts";

type ListRow = typeof shoppingLists.$inferSelect;
type ItemRow = typeof shoppingItems.$inferSelect;

/**
 * A list's item counts over its rows of `shopping_items`, also when a left join finds none. Cleared
 * items are deleted, so every bought row is one not yet cleared.
 */
const itemCountColumns = {
  openItemCount: sql<number>`count(${shoppingItems.id}) - count(${shoppingItems.boughtAt})`.mapWith(
    Number,
  ),
  boughtItemCount: count(shoppingItems.boughtAt),
};

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteShoppingListRepository implements ShoppingListRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  listSummaries(familyId: string, viewerId: string): ShoppingListSummary[] {
    return this.#db
      .select({
        ...getTableColumns(shoppingLists),
        ...itemCountColumns,
        pinned: exists(
          this.#db
            .select()
            .from(shoppingListPins)
            .where(
              and(
                eq(shoppingListPins.listId, shoppingLists.id),
                eq(shoppingListPins.memberId, viewerId),
              ),
            ),
        ).mapWith(Boolean),
      })
      .from(shoppingLists)
      .leftJoin(
        shoppingItems,
        and(
          eq(shoppingItems.familyId, shoppingLists.familyId),
          eq(shoppingItems.listId, shoppingLists.id),
        ),
      )
      .where(
        and(
          eq(shoppingLists.familyId, familyId),
          or(eq(shoppingLists.visibility, "shared"), eq(shoppingLists.ownerId, viewerId)),
        ),
      )
      .groupBy(shoppingLists.id)
      .orderBy(asc(shoppingLists.createdAt), asc(shoppingLists.id))
      .all()
      .map(({ openItemCount, boughtItemCount, pinned, ...row }) => ({
        list: toList(row),
        openItemCount,
        boughtItemCount,
        pinned,
      }));
  }

  findList(familyId: string, listId: string): ShoppingList | undefined {
    const row = this.#db
      .select()
      .from(shoppingLists)
      .where(and(eq(shoppingLists.familyId, familyId), eq(shoppingLists.id, listId)))
      .get();
    return row === undefined ? undefined : toList(row);
  }

  itemCounts(familyId: string, listId: string): ShoppingItemCounts {
    const row = this.#db
      .select(itemCountColumns)
      .from(shoppingItems)
      .where(and(eq(shoppingItems.familyId, familyId), eq(shoppingItems.listId, listId)))
      .get();
    return row ?? { openItemCount: 0, boughtItemCount: 0 };
  }

  addList(list: ShoppingList): void {
    this.#db.insert(shoppingLists).values(list).run();
  }

  updateList(list: ShoppingList): void {
    this.#db
      .update(shoppingLists)
      .set({
        name: list.name,
        visibility: list.visibility,
        archivedAt: list.archivedAt,
        updatedAt: list.updatedAt,
      })
      .where(and(eq(shoppingLists.familyId, list.familyId), eq(shoppingLists.id, list.id)))
      .run();
  }

  deleteList(familyId: string, listId: string): void {
    deleteLists(this.#db, familyId, [listId]);
  }

  isPinned(familyId: string, listId: string, memberId: string): boolean {
    const row = this.#db
      .select({ listId: shoppingListPins.listId })
      .from(shoppingListPins)
      .where(pinOf(familyId, listId, memberId))
      .get();
    return row !== undefined;
  }

  pin(familyId: string, listId: string, memberId: string, at: Date): void {
    this.#db
      .insert(shoppingListPins)
      .values({ familyId, listId, memberId, pinnedAt: at })
      .onConflictDoNothing()
      .run();
  }

  unpin(familyId: string, listId: string, memberId: string): void {
    this.#db
      .delete(shoppingListPins)
      .where(pinOf(familyId, listId, memberId))
      .run();
  }

  itemsOf(familyId: string, listId: string): ShoppingItem[] {
    return this.#db
      .select()
      .from(shoppingItems)
      .where(and(eq(shoppingItems.familyId, familyId), eq(shoppingItems.listId, listId)))
      .all()
      .map(toItem);
  }

  findItem(familyId: string, itemId: string): ShoppingItem | undefined {
    const row = this.#db
      .select()
      .from(shoppingItems)
      .where(and(eq(shoppingItems.familyId, familyId), eq(shoppingItems.id, itemId)))
      .get();
    return row === undefined ? undefined : toItem(row);
  }

  addItem(item: ShoppingItem): void {
    this.#db.insert(shoppingItems).values(toItemRow(item)).run();
  }

  updatePurchase(item: ShoppingItem): void {
    const { boughtBy, boughtAt, countedInHistory, updatedAt } = toItemRow(item);
    this.#db
      .update(shoppingItems)
      .set({ boughtBy, boughtAt, countedInHistory, updatedAt })
      .where(and(eq(shoppingItems.familyId, item.familyId), eq(shoppingItems.id, item.id)))
      .run();
  }

  updateFields(item: ShoppingItem): void {
    const { name, quantityThousandths, unit, category, note, updatedAt } = toItemRow(item);
    this.#db
      .update(shoppingItems)
      .set({ name, quantityThousandths, unit, category, note, updatedAt })
      .where(and(eq(shoppingItems.familyId, item.familyId), eq(shoppingItems.id, item.id)))
      .run();
  }

  deleteItem(familyId: string, itemId: string): void {
    this.#db
      .delete(shoppingItems)
      .where(and(eq(shoppingItems.familyId, familyId), eq(shoppingItems.id, itemId)))
      .run();
  }

  deleteBoughtItems(familyId: string, listId: string, itemIds?: readonly string[]): number {
    if (itemIds?.length === 0) return 0;
    return this.#db
      .delete(shoppingItems)
      .where(
        and(
          eq(shoppingItems.familyId, familyId),
          eq(shoppingItems.listId, listId),
          isNotNull(shoppingItems.boughtAt),
          itemIds === undefined ? undefined : inArray(shoppingItems.id, [...itemIds]),
        ),
      )
      .run().changes;
  }

  categoryOrder(familyId: string): readonly string[] | undefined {
    return this.#db
      .select({ categories: shoppingCategoryOrder.categories })
      .from(shoppingCategoryOrder)
      .where(eq(shoppingCategoryOrder.familyId, familyId))
      .get()?.categories;
  }

  saveCategoryOrder(familyId: string, categories: readonly string[], at: Date): void {
    const saved = { categories: [...categories], updatedAt: at };
    this.#db
      .insert(shoppingCategoryOrder)
      .values({ familyId, ...saved })
      .onConflictDoUpdate({ target: shoppingCategoryOrder.familyId, set: saved })
      .run();
  }
}

/**
 * Deletes every list, item, pin, the category order, the history, the favourites and the applied
 * offline changes of the family through `db`, the platform's open transaction: items and pins
 * first, as they point at their lists.
 */
export function deleteShoppingListData(db: Db, familyId: string): void {
  db.delete(shoppingAppliedChanges).where(eq(shoppingAppliedChanges.familyId, familyId)).run();
  db.delete(shoppingHistory).where(eq(shoppingHistory.familyId, familyId)).run();
  db.delete(shoppingFavourites).where(eq(shoppingFavourites.familyId, familyId)).run();
  db.delete(shoppingCategoryOrder).where(eq(shoppingCategoryOrder.familyId, familyId)).run();
  db.delete(shoppingListPins).where(eq(shoppingListPins.familyId, familyId)).run();
  db.delete(shoppingItems).where(eq(shoppingItems.familyId, familyId)).run();
  db.delete(shoppingLists).where(eq(shoppingLists.familyId, familyId)).run();
}

/**
 * Deletes a removed member's private lists, with their items and pins, and the member's own pins,
 * through `db`, the platform's open transaction. Their shared lists and the items they added or
 * bought stay, still naming them (docs/modules/decisions/0012-removed-member-handler.md).
 */
export function deleteMemberShoppingData(db: Db, familyId: string, memberId: string): void {
  const privateListIds = db
    .select({ id: shoppingLists.id })
    .from(shoppingLists)
    .where(
      and(
        eq(shoppingLists.familyId, familyId),
        eq(shoppingLists.ownerId, memberId),
        eq(shoppingLists.visibility, "private"),
      ),
    )
    .all()
    .map(({ id }) => id);
  deleteLists(db, familyId, privateListIds);
  db.delete(shoppingListPins)
    .where(and(eq(shoppingListPins.familyId, familyId), eq(shoppingListPins.memberId, memberId)))
    .run();
}

/** Deletes the family's lists with these ids, their items and pins first, as they point at them. */
function deleteLists(db: Db, familyId: string, listIds: readonly string[]): void {
  if (listIds.length === 0) return;
  db.delete(shoppingListPins)
    .where(and(eq(shoppingListPins.familyId, familyId), inArray(shoppingListPins.listId, listIds)))
    .run();
  db.delete(shoppingItems)
    .where(and(eq(shoppingItems.familyId, familyId), inArray(shoppingItems.listId, listIds)))
    .run();
  db.delete(shoppingLists)
    .where(and(eq(shoppingLists.familyId, familyId), inArray(shoppingLists.id, listIds)))
    .run();
}

/** The one pin of the member on the list, in the family. */
function pinOf(familyId: string, listId: string, memberId: string) {
  return and(
    eq(shoppingListPins.familyId, familyId),
    eq(shoppingListPins.listId, listId),
    eq(shoppingListPins.memberId, memberId),
  );
}

function toList(row: ListRow): ShoppingList {
  return { ...row };
}

function toItem(row: ItemRow): ShoppingItem {
  const { boughtBy, boughtAt, quantityThousandths, unit, category, ...rest } = row;
  // The table's CHECK keeps the two both null or both set. Only the domain's keys are written, so
  // an unknown key is never there; were one, it reads as no unit, or as `other`.
  return {
    ...rest,
    quantity: quantityFromThousandths(quantityThousandths),
    unit: unit !== null && isUnitKey(unit) ? unit : null,
    category: isCategoryKey(category) ? category : DEFAULT_CATEGORY,
    bought: boughtBy === null || boughtAt === null ? null : { by: boughtBy, at: boughtAt },
  };
}

function toItemRow(item: ShoppingItem): ItemRow {
  const { bought, quantity, ...rest } = item;
  return {
    ...rest,
    quantityThousandths: quantityToThousandths(quantity),
    boughtBy: bought?.by ?? null,
    boughtAt: bought?.at ?? null,
  };
}
