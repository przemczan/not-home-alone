import { and, eq, gte, lt } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { Favourite } from "../../domain/favourite.ts";
import type { HistoryEntry } from "../../domain/history.ts";
import {
  DEFAULT_CATEGORY,
  isCategoryKey,
  isUnitKey,
  quantityFromThousandths,
  quantityToThousandths,
} from "../../domain/item-fields.ts";
import type { ShoppingHistoryRepository } from "../../ports/shopping-history-repository.ts";
import { shoppingFavourites, shoppingHistory } from "./schema.ts";

type EntryRow = typeof shoppingHistory.$inferSelect;

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteShoppingHistoryRepository implements ShoppingHistoryRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  findEntry(familyId: string, nameKey: string): HistoryEntry | undefined {
    const row = this.#db
      .select()
      .from(shoppingHistory)
      .where(and(eq(shoppingHistory.familyId, familyId), eq(shoppingHistory.nameKey, nameKey)))
      .get();
    return row === undefined ? undefined : toEntry(row);
  }

  saveEntry(entry: HistoryEntry): void {
    const row = toEntryRow(entry);
    const { name, category, unit, lastQuantityThousandths, timesBought, lastBoughtAt, updatedAt } =
      row;
    this.#db
      .insert(shoppingHistory)
      .values(row)
      .onConflictDoUpdate({
        target: [shoppingHistory.familyId, shoppingHistory.nameKey],
        set: {
          name,
          category,
          unit,
          lastQuantityThousandths,
          timesBought,
          lastBoughtAt,
          updatedAt,
        },
      })
      .run();
  }

  entries(familyId: string, since: Date): HistoryEntry[] {
    return this.#db
      .select()
      .from(shoppingHistory)
      .where(and(eq(shoppingHistory.familyId, familyId), gte(shoppingHistory.lastBoughtAt, since)))
      .all()
      .map(toEntry);
  }

  removeEntry(familyId: string, entryId: string): boolean {
    return (
      this.#db
        .delete(shoppingHistory)
        .where(and(eq(shoppingHistory.familyId, familyId), eq(shoppingHistory.id, entryId)))
        .run().changes > 0
    );
  }

  removeBoughtBefore(familyId: string, cutoff: Date): number {
    return this.#db
      .delete(shoppingHistory)
      .where(and(eq(shoppingHistory.familyId, familyId), lt(shoppingHistory.lastBoughtAt, cutoff)))
      .run().changes;
  }

  favourites(familyId: string): Favourite[] {
    return this.#db
      .select()
      .from(shoppingFavourites)
      .where(eq(shoppingFavourites.familyId, familyId))
      .all();
  }

  star(favourite: Favourite): Favourite {
    this.#db.insert(shoppingFavourites).values(favourite).onConflictDoNothing().run();
    const row = this.#db
      .select()
      .from(shoppingFavourites)
      .where(
        and(
          eq(shoppingFavourites.familyId, favourite.familyId),
          eq(shoppingFavourites.nameKey, favourite.nameKey),
        ),
      )
      .get();
    // The insert above or an earlier one left the row there.
    return row ?? favourite;
  }

  unstar(familyId: string, favouriteId: string): boolean {
    return (
      this.#db
        .delete(shoppingFavourites)
        .where(
          and(eq(shoppingFavourites.familyId, familyId), eq(shoppingFavourites.id, favouriteId)),
        )
        .run().changes > 0
    );
  }
}

function toEntry(row: EntryRow): HistoryEntry {
  const { lastQuantityThousandths, unit, category, ...rest } = row;
  // Only the domain's keys are written; were an unknown one there, it reads as no unit, or `other`.
  return {
    ...rest,
    lastQuantity: quantityFromThousandths(lastQuantityThousandths),
    unit: unit !== null && isUnitKey(unit) ? unit : null,
    category: isCategoryKey(category) ? category : DEFAULT_CATEGORY,
  };
}

function toEntryRow(entry: HistoryEntry): EntryRow {
  const { lastQuantity, ...rest } = entry;
  return { ...rest, lastQuantityThousandths: quantityToThousandths(lastQuantity) };
}
