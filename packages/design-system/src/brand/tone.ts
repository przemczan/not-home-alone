/**
 * Which theme the brand takes its colours from. The logo is never recoloured
 * (docs/design-system/spec.md#logo), so a tone only picks the light or dark colours:
 * - `auto` follows the page's theme;
 * - `light` / `dark` keep that theme's colours, whatever the page's theme.
 */
export type BrandTone = "auto" | "light" | "dark";

/** The theme set as `data-theme` on the brand's root; none for `auto`. */
export function toneTheme(tone: BrandTone): "light" | "dark" | undefined {
  return tone === "light" || tone === "dark" ? tone : undefined;
}
