/**
 * The shared states of every clickable element (spec.md › Interaction states), as class strings
 * the components compose with `cn()`:
 * - hover: each component adds its own `hover:` colours; Tailwind v4 applies `hover:` only under
 *   `@media (hover: hover)`, so a tap never leaves a stuck hover;
 * - focus: the base `:focus-visible` rule draws a 2px `ring` outline at 2px offset (theme.css), so
 *   components add nothing, and never `outline-none`, but for a menu's items and a list's options,
 *   whose highlight fill marks focus; `focus-ring-inset` draws it inside instead;
 * - disabled: `not-allowed` at 50% opacity, whether disabled natively, by `aria-disabled` or by
 *   Radix's `data-disabled`.
 */
export const clickable = "cursor-pointer";

/** The disabled state of a clickable element. */
export const disabledState =
  "disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 data-disabled:cursor-not-allowed data-disabled:opacity-50";

/** A clickable element with its disabled state: what a button, a row or an option starts from. */
export const interactive = `${clickable} ${disabledState}`;
