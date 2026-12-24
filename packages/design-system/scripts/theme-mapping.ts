import { isThemed, type Token } from "./token-source.ts";

/**
 * How each token of tokens.json reaches Tailwind (docs/design-system/spec.md): as a
 * theme variable, as an `@utility`, or not at all, with the reason. A token none of these rules
 * covers stops the generator, so a new token can't silently map to nothing.
 */
export type Exposure =
  | { readonly kind: "theme"; readonly variable: string }
  | { readonly kind: "utility"; readonly utility: string; readonly property: string }
  | { readonly kind: "not-exposed"; readonly reason: string };

export type GroupKey =
  | "color"
  | "spacing"
  | "radius"
  | "shadow"
  | "blur"
  | "fontWeight"
  | "fontSize"
  | "lineHeight"
  | "letterSpacing"
  | "borderWidth"
  | "duration"
  | "easing"
  | "scale"
  | "zIndex";

/**
 * Every custom property the package defines carries this prefix, the ramps included
 * (docs/design-system/decisions/0015-redesign-direction.md). Tailwind maps the tokens without it,
 * so a copied shadcn/ui component's `bg-primary` works as it is.
 */
export const tokenPrefix = "nha-";

/** A token's name as Tailwind knows it: without the prefix. */
export function unprefixed(token: Token): string {
  if (!token.name.startsWith(tokenPrefix))
    throw new Error(`The token "${token.name}" lacks the "${tokenPrefix}" prefix.`);
  return token.name.slice(tokenPrefix.length);
}

/**
 * Tokens only the phone draws with (docs/mobile-app/ui-guidelines.md, section 8). They live in the one
 * token source, but give the web no theme variable or utility.
 */
const phoneOnlyTokens: ReadonlySet<string> = new Set([
  "page",
  "fill",
  "fill-dock",
  "dock",
  "dock-border",
  "stage",
  "dock-tab-height",
  "option-tile-height",
  "option-tile-height-tall",
  "dock-radius",
  "lead-radius",
  "text-status",
  "text-panel",
]);

const layoutSizes: Readonly<Record<string, string>> = {
  "space-1": "--spacing",
  "control-md": "--spacing-control-md",
  "control-lg": "--spacing-control-lg",
  "row-default": "--spacing-row",
  "row-relaxed": "--spacing-row-relaxed",
  "sidebar-width": "--spacing-sidebar",
  "sidebar-collapsed": "--spacing-sidebar-collapsed",
  "topbar-height": "--spacing-topbar",
  "bottom-bar-height": "--spacing-bottom-bar",
  "page-padding": "--spacing-page",
  "card-padding": "--spacing-card",
  "field-xs": "--container-field-xs",
  "field-sm": "--container-field-sm",
  "field-md": "--container-field-md",
  "field-lg": "--container-field-lg",
  "form-max": "--container-form",
  "aside-width": "--container-aside",
  "content-narrow": "--container-content-narrow",
  "content-max": "--container-content",
};

const shadows: Readonly<Record<string, string>> = {
  "shadow-xs": "--shadow-xs",
  "shadow-sm": "--shadow-sm",
  "shadow-md": "--shadow-md",
  "shadow-lg": "--shadow-lg",
  "shadow-halo": "--shadow-halo",
};

/** `backdrop-blur-overlay`: Tailwind's blur utilities read the `--blur-*` namespace. */
const blurs: Readonly<Record<string, string>> = {
  "overlay-blur": "--blur-overlay",
};

const fontWeights: Readonly<Record<string, string>> = {
  "weight-regular": "--font-weight-normal",
  "weight-medium": "--font-weight-medium",
  "weight-semibold": "--font-weight-semibold",
};

function themeVariable(variable: string): Exposure {
  return { kind: "theme", variable };
}

function notExposed(reason: string): Exposure {
  return { kind: "not-exposed", reason };
}

function colorExposure(token: Token): Exposure {
  const name = unprefixed(token);
  if (name.startsWith("chart-"))
    return notExposed("Charts are not ported yet; the first chart exposes these.");
  // A ramp step (`ember-500`, `white`) has a literal value; aliases are references, per-theme
  // values or, like `ring-halo`, a literal of their own.
  if (!isThemed(token.value) && !token.value.startsWith("{") && /^[a-z]+(-\d+)?$/.test(name))
    return notExposed("A ramp: use it through the semantic aliases.");
  return themeVariable(`--color-${name}`);
}

/** Maps a token through a table; one not in it is `notExposed` for the reason given, or an error without one. */
function lookup(
  table: Readonly<Record<string, string>>,
  token: Token,
  otherwise?: string,
): Exposure {
  const variable = table[unprefixed(token)];
  if (variable !== undefined) return themeVariable(variable);
  if (otherwise === undefined)
    throw new Error(
      `No theme mapping for the token "${token.name}": add it to scripts/theme-mapping.ts.`,
    );
  return notExposed(otherwise);
}

/** `--nha-radius-md` is `rounded-md`: the scale's steps keep Tailwind's names. */
function sameName(token: Token): Exposure {
  return themeVariable(`--${unprefixed(token)}`);
}

function utility(property: string, name: (token: Token) => string = unprefixed) {
  return (token: Token): Exposure => ({ kind: "utility", utility: name(token), property });
}

/** One mapping per token group; the Record type makes a new group in tokens.json a compile error here. */
const exposureByGroup: Readonly<Record<GroupKey, (token: Token) => Exposure>> = {
  color: colorExposure,
  spacing: (token) =>
    lookup(layoutSizes, token, "A multiple of --spacing (space-1): `p-5` is space-5."),
  radius: sameName,
  shadow: (token) => lookup(shadows, token),
  blur: (token) => lookup(blurs, token),
  fontWeight: (token) => lookup(fontWeights, token),
  fontSize: () => notExposed("Font sizes are set by the type-* roles, never one by one."),
  lineHeight: sameName,
  letterSpacing: sameName,
  easing: sameName,
  borderWidth: () => notExposed("Tailwind's `border` is this 1px."),
  duration: utility("transition-duration"),
  // `active:scale-press`: the press-scale token, as Tailwind's scale-* utilities set it.
  scale: utility("scale", (token) => `scale-${unprefixed(token).replace(/-scale$/, "")}`),
  zIndex: utility("z-index"),
};

export function exposureOf(group: GroupKey, token: Token): Exposure {
  if (phoneOnlyTokens.has(unprefixed(token)))
    return notExposed("Phone only: the web has no dock to draw with it.");
  return exposureByGroup[group](token);
}

/** The Tailwind namespaces theme.css empties before mapping tokens in, so no default value is left. */
export const resetNamespaces = [
  "--color-*",
  "--container-*",
  "--radius-*",
  "--shadow-*",
  "--inset-shadow-*",
  "--drop-shadow-*",
  "--text-shadow-*",
  "--blur-*",
  "--text-*",
  "--font-*",
  "--leading-*",
  "--tracking-*",
  "--ease-*",
  "--animate-*",
] as const;
