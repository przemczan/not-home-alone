import { DEFAULT_CATEGORY, type CategoryKey, type UnitKey } from "./item-fields.ts";
import { historyKey } from "./names.ts";
import type { ShoppingItem } from "./shopping-item.ts";

/** How long an entry stays without a buy (docs/shopping-list/decisions/0003-history-and-favourites.md). */
export const HISTORY_MONTHS = 12;

/** The family's history entry for one item name: what a suggestion needs of its buys. */
export interface HistoryEntry {
  readonly id: string;
  readonly familyId: string;
  /** The name it matches by: {@link historyKey}. */
  readonly nameKey: string;
  /** The name as last ticked. */
  readonly name: string;
  readonly category: CategoryKey;
  readonly unit: UnitKey | null;
  readonly lastQuantity: number;
  /** How many items of the name were ticked on shared lists, each once; at least 1. */
  readonly timesBought: number;
  readonly lastBoughtAt: Date;
  readonly updatedAt: Date;
}

/**
 * The entry after `item` was ticked at `boughtAt` on a shared list; `newId` names the entry when
 * the name has none yet. An item `alreadyCounted` (ticked before, then unticked) refreshes the
 * entry without adding to its times bought. A tick older than the entry's last buy never rolls it
 * back: it keeps the newer name, category, unit and quantity. An item left in the default category
 * keeps the category the entry learned from an earlier buy.
 */
export function recordPurchase(
  entry: HistoryEntry | undefined,
  item: ShoppingItem,
  boughtAt: Date,
  alreadyCounted: boolean,
  newId: string,
): HistoryEntry {
  if (entry === undefined) {
    return {
      id: newId,
      familyId: item.familyId,
      nameKey: historyKey(item.name),
      name: item.name,
      category: item.category,
      unit: item.unit,
      lastQuantity: item.quantity,
      timesBought: 1,
      lastBoughtAt: boughtAt,
      updatedAt: boughtAt,
    };
  }
  const timesBought = alreadyCounted ? entry.timesBought : entry.timesBought + 1;
  if (boughtAt.getTime() < entry.lastBoughtAt.getTime()) {
    return { ...entry, timesBought };
  }
  return {
    ...entry,
    name: item.name,
    category: item.category === DEFAULT_CATEGORY ? entry.category : item.category,
    unit: item.unit,
    lastQuantity: item.quantity,
    timesBought,
    lastBoughtAt: boughtAt,
    updatedAt: boughtAt,
  };
}

/**
 * The oldest last buy an entry may have at `now` and stay: 12 calendar months before, in UTC. A day
 * the month lacks (29 February, 31 March's month before) falls on that month's last day.
 */
export function historyCutoff(now: Date): Date {
  const months = now.getUTCFullYear() * 12 + now.getUTCMonth() - HISTORY_MONTHS;
  const year = Math.floor(months / 12);
  const month = months - year * 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      year,
      month,
      Math.min(now.getUTCDate(), lastDay),
      now.getUTCHours(),
      now.getUTCMinutes(),
      now.getUTCSeconds(),
      now.getUTCMilliseconds(),
    ),
  );
}
