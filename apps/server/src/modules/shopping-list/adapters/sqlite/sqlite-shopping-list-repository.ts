import { and, asc, count, eq, getTableColumns, isNotNull, isNull } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import {
  DEFAULT_CATEGORY,
  isCategoryKey,
  isUnitKey,
  quantityFromThousandths,
  quantityToThousandths,
} from "../../domain/item-fields.ts";
import type { ShoppingItem } from "../../domain/shopping-item.ts";
import type { ShoppingList, ShoppingListSummary } from "../../domain/shopping-list.ts";
import type { ShoppingListRepository } from "../../ports/shopping-list-repository.ts";
import { shoppingCategoryOrder, shoppingItems, shoppingLists } from "./schema.ts";

type ListRow = typeof shoppingLists.$inferSelect;
type ItemRow = typeof shoppingItems.$inferSelect;

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteShoppingListRepository implements ShoppingListRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  listSummaries(familyId: string): ShoppingListSummary[] {
    return this.#db
      .select({ ...getTableColumns(shoppingLists), openItemCount: count(shoppingItems.id) })
      .from(shoppingLists)
      .leftJoin(
        shoppingItems,
        and(
          eq(shoppingItems.familyId, shoppingLists.familyId),
          eq(shoppingItems.listId, shoppingLists.id),
          isNull(shoppingItems.boughtAt),
        ),
      )
      .where(eq(shoppingLists.familyId, familyId))
      .groupBy(shoppingLists.id)
      .orderBy(asc(shoppingLists.createdAt), asc(shoppingLists.id))
      .all()
      .map(({ openItemCount, ...row }) => ({ list: toList(row), openItemCount }));
  }

  findList(familyId: string, listId: string): ShoppingList | undefined {
    const row = this.#db
      .select()
      .from(shoppingLists)
      .where(and(eq(shoppingLists.familyId, familyId), eq(shoppingLists.id, listId)))
      .get();
    return row === undefined ? undefined : toList(row);
  }

  openItemCount(familyId: string, listId: string): number {
    const row = this.#db
      .select({ open: count() })
      .from(shoppingItems)
      .where(
        and(
          eq(shoppingItems.familyId, familyId),
          eq(shoppingItems.listId, listId),
          isNull(shoppingItems.boughtAt),
        ),
      )
      .get();
    return row?.open ?? 0;
  }

  addList(list: ShoppingList): void {
    this.#db.insert(shoppingLists).values(list).run();
  }

  updateList(list: ShoppingList): void {
    this.#db
      .update(shoppingLists)
      .set({ name: list.name, updatedAt: list.updatedAt })
      .where(and(eq(shoppingLists.familyId, list.familyId), eq(shoppingLists.id, list.id)))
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
    const { boughtBy, boughtAt, updatedAt } = toItemRow(item);
    this.#db
      .update(shoppingItems)
      .set({ boughtBy, boughtAt, updatedAt })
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

  deleteBoughtItems(familyId: string, listId: string): number {
    return this.#db
      .delete(shoppingItems)
      .where(
        and(
          eq(shoppingItems.familyId, familyId),
          eq(shoppingItems.listId, listId),
          isNotNull(shoppingItems.boughtAt),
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
 * Deletes every list, item and the category order of the family through `db`, the platform's open
 * transaction: items first, as they point at their lists.
 */
export function deleteShoppingListData(db: Db, familyId: string): void {
  db.delete(shoppingCategoryOrder).where(eq(shoppingCategoryOrder.familyId, familyId)).run();
  db.delete(shoppingItems).where(eq(shoppingItems.familyId, familyId)).run();
  db.delete(shoppingLists).where(eq(shoppingLists.familyId, familyId)).run();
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
