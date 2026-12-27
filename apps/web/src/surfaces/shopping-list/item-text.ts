import { CATEGORY_KEYS, type CategoryKey, type ShoppingItem } from "@nothomealone/contracts";

/**
 * The categories in the family's order, each once; any the order lacks come at the end, in their
 * fixed order.
 */
export function orderedCategories(order: readonly CategoryKey[] | undefined): CategoryKey[] {
  const known = new Set<string>(CATEGORY_KEYS);
  const ordered = [...new Set(order ?? [])].filter((key) => known.has(key));
  return [...ordered, ...CATEGORY_KEYS.filter((key) => !ordered.includes(key))];
}

export interface CategoryGroup<Item extends ShoppingItem = ShoppingItem> {
  readonly category: CategoryKey;
  readonly items: readonly Item[];
}

/** The items under their categories, in the family's order; empty categories are left out. */
export function groupByCategory<Item extends ShoppingItem>(
  items: readonly Item[],
  order: readonly CategoryKey[] | undefined,
): CategoryGroup<Item>[] {
  // Every known category is in the order, those it lacks at the end; the contract's schema turns
  // away any other key, so no item is left out.
  return orderedCategories(order)
    .map((category) => ({
      category,
      items: items.filter((item) => item.category === category),
    }))
    .filter((group) => group.items.length > 0);
}
