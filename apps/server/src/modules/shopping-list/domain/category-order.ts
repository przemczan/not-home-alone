import { InvalidCategoryOrder } from "./errors.ts";
import { CATEGORY_KEYS, isCategoryKey, type CategoryKey } from "./item-fields.ts";

/** The order a family starts with, until a member changes it: the categories' own order. */
export const DEFAULT_CATEGORY_ORDER: readonly CategoryKey[] = CATEGORY_KEYS;

/**
 * A new order a member gives: only known keys, each at most once. It may lack keys, which come at
 * the end when read ({@link completed}).
 */
export function reordered(order: readonly string[]): CategoryKey[] {
  const keys: CategoryKey[] = [];
  for (const key of order) {
    if (!isCategoryKey(key)) throw new InvalidCategoryOrder(`"${key}" is not a known category.`);
    if (keys.includes(key)) throw new InvalidCategoryOrder(`"${key}" is given twice.`);
    keys.push(key);
  }
  return keys;
}

/**
 * The order as read: the stored keys, then every key they lack, in the default order. No stored
 * order gives the default; a key no longer known, or given twice, is skipped.
 */
export function completed(stored: readonly string[] | undefined): CategoryKey[] {
  const keys: CategoryKey[] = [];
  for (const key of stored ?? []) {
    if (isCategoryKey(key) && !keys.includes(key)) keys.push(key);
  }
  return [...keys, ...DEFAULT_CATEGORY_ORDER.filter((key) => !keys.includes(key))];
}
