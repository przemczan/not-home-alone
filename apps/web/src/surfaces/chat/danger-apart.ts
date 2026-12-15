import type { MenuItem } from "@nothomealone/design-system";

/**
 * Whether a separator goes above the item at `index`: the first destructive one of a run, below
 * others, as Chat's menus and sheets set Leave and Delete apart.
 */
export function separatesDanger(
  items: readonly { readonly danger?: boolean }[],
  index: number,
): boolean {
  return index > 0 && items[index]?.danger === true && items[index - 1]?.danger !== true;
}

/** The menu's items, with a separator above its destructive ones. */
export function withDangerApart(items: readonly MenuItem[]): MenuItem[] {
  return items.flatMap((item, index) =>
    separatesDanger(items, index) ? [{ divider: true }, item] : [item],
  );
}
