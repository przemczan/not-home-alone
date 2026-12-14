// Not the package's main entry, which brings React components into the Vite config.
import { PRODUCT_NAME } from "@nothomealone/design-system/brand/product-name";
import { loadTokenSource, resolveValue } from "@nothomealone/design-system/tokens/source";

/** Where the build writes the manifest, and where index.html links it. */
export const MANIFEST_PATH = "/manifest.webmanifest";

/** A launcher icon of the manifest, by its file in the design system's `src/brand/`. */
export interface ManifestIcon {
  readonly file: string;
  readonly size: number;
  readonly purpose: "any" | "maskable";
}

/**
 * The 512px icon serves as the maskable one too: the brand renders the mark at 75% of the icon,
 * inside the launchers' safe zone (packages/design-system/scripts/render-brand-icons.ts).
 */
export const manifestIcons: readonly ManifestIcon[] = [
  { file: "icon-192.png", size: 192, purpose: "any" },
  { file: "icon-512.png", size: 512, purpose: "any" },
  { file: "icon-512.png", size: 512, purpose: "maskable" },
];

/** The design system's `--nha-background` in each theme, which the browser paints around the app. */
export interface ThemeColours {
  readonly light: string;
  readonly dark: string;
}

export function themeColours(): ThemeColours {
  const source = loadTokenSource();
  return {
    light: resolveValue(source, "nha-background", "light").toLowerCase(),
    dark: resolveValue(source, "nha-background", "dark").toLowerCase(),
  };
}

export interface WebManifest {
  readonly id: string;
  readonly name: string;
  readonly short_name: string;
  readonly start_url: string;
  readonly scope: string;
  readonly display: "standalone";
  readonly background_color: string;
  readonly theme_color: string;
  readonly icons: readonly {
    readonly src: string;
    readonly sizes: string;
    readonly type: "image/png";
    readonly purpose: ManifestIcon["purpose"];
  }[];
}

/**
 * The app's web manifest. A manifest has one colour for both themes, so it takes the light one,
 * the theme a first visit most likely shows; index.html's theme-color metas follow the system's.
 * `iconUrl` gives the same-origin path the build serves a brand file at.
 */
export function webManifest(
  iconUrl: (file: string) => string,
  colours: ThemeColours = themeColours(),
): WebManifest {
  return {
    id: "/",
    name: PRODUCT_NAME,
    short_name: PRODUCT_NAME,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: colours.light,
    theme_color: colours.light,
    icons: manifestIcons.map((icon) => ({
      src: iconUrl(icon.file),
      sizes: `${String(icon.size)}x${String(icon.size)}`,
      type: "image/png",
      purpose: icon.purpose,
    })),
  };
}
