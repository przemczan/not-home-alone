import {
  CATEGORY_KEYS,
  QUANTITY_DECIMAL_PLACES,
  QUANTITY_MAX,
  type CategoryKey,
  type ShoppingItem,
  type UnitKey,
} from "@nothomealone/contracts";
import type { TFunction } from "i18next";

/** A quantity as the screen's language writes it: 0.5 is "0,5" in Polish. */
export function formatQuantity(quantity: number, language: string): string {
  return new Intl.NumberFormat(language, {
    maximumFractionDigits: QUANTITY_DECIMAL_PLACES,
    useGrouping: false,
  }).format(quantity);
}

/**
 * How much to buy, such as "2 bottles" or "0,5 kg"; empty for a plain 1 with no unit, which goes
 * without saying.
 */
export function amountOf(
  item: Pick<ShoppingItem, "quantity" | "unit">,
  t: TFunction<"shopping-list">,
  language: string,
): string {
  const amount = formatQuantity(item.quantity, language);
  if (item.unit === null) return item.quantity === 1 ? "" : amount;
  return t(`amounts.${item.unit}`, { count: item.quantity, amount });
}

/**
 * Reads a quantity typed in either language's way ("0.5" or "0,5"): a positive number up to the
 * maximum with at most 3 decimal places, else undefined.
 */
export function parseQuantity(text: string): number | undefined {
  const normalised = text.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(normalised)) return undefined;
  const [, decimals = ""] = normalised.split(".");
  if (decimals.length > QUANTITY_DECIMAL_PLACES) return undefined;
  const value = Number(normalised);
  return value > 0 && value <= QUANTITY_MAX ? value : undefined;
}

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

/** The labels of the units for a Select, "no unit" first. */
export function unitOptions(t: TFunction<"shopping-list">, units: readonly UnitKey[]) {
  return [
    { value: "", label: t("item.noUnit") },
    ...units.map((unit) => ({ value: unit, label: t(`units.${unit}`) })),
  ];
}
