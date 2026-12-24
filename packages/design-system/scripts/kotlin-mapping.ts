import { isThemed, type Token } from "./token-source.ts";
import { unprefixed, type GroupKey } from "./theme-mapping.ts";

/**
 * How each token of tokens.json reaches the phone's Tokens.kt (docs/mobile-app/decisions/0003-one-token-source.md):
 * as a property of a Kotlin class or object, or not at all, with the reason. A token none of these rules
 * covers stops the generator, so a new token can't silently miss the phone.
 */
export type KotlinMapping =
  | { readonly kind: "kotlin"; readonly owner: string; readonly property: string }
  | { readonly kind: "not-mapped"; readonly reason: string };

/**
 * A token name as a Kotlin property: kebab-case to lowerCamelCase, a digit group after a digit group
 * joined with `Point` (`space-0-5` is `space0Point5`, `text-2xl` is `text2xl`).
 */
export function kotlinName(name: string): string {
  const [first = "", ...rest] = name.split("-");
  let previous = first;
  let result = first;
  for (const part of rest) {
    if (/^\d+$/.test(part) && /^\d+$/.test(previous)) result += `Point${part}`;
    else if (/^\d/.test(part)) result += part;
    else result += part.charAt(0).toUpperCase() + part.slice(1);
    previous = part;
  }
  return result;
}

/** The member colours' tones, as the properties of NhaMemberColor. */
const memberTones: Readonly<Record<string, string>> = {
  "": "color",
  "-subtle": "subtle",
  "-foreground": "foreground",
};

/** Spacing tokens the phone has a use for; the space-* steps are matched by their prefix. */
const phoneSizes = new Set([
  "control-md",
  "control-lg",
  "row-default",
  "row-relaxed",
  "topbar-height",
  "bottom-bar-height",
  "dock-tab-height",
  "option-tile-height",
  "option-tile-height-tall",
  "card-padding",
]);

const webLayoutSizes = new Set([
  "sidebar-width",
  "sidebar-collapsed",
  "page-padding",
  "field-xs",
  "field-sm",
  "field-md",
  "field-lg",
  "form-max",
  "aside-width",
  "content-narrow",
  "content-max",
]);

function property(owner: string, name: string): KotlinMapping {
  return { kind: "kotlin", owner, property: name };
}

function notMapped(reason: string): KotlinMapping {
  return { kind: "not-mapped", reason };
}

function uncovered(token: Token): never {
  throw new Error(
    `No Kotlin mapping for the token "${token.name}": add it to scripts/kotlin-mapping.ts.`,
  );
}

function colorMapping(token: Token): KotlinMapping {
  const name = unprefixed(token);
  if (name.startsWith("chart-"))
    return notMapped("Charts are not ported yet; the first chart maps these.");
  // The same ramp test as theme-mapping.ts: a literal, unthemed value under a one-word name.
  if (!isThemed(token.value) && !token.value.startsWith("{") && /^[a-z]+(-\d+)?$/.test(name))
    return notMapped("A ramp: use it through the semantic aliases.");
  const member = /^member-([a-z]+)(-subtle|-foreground)?$/.exec(name);
  if (member !== null) {
    const tone = memberTones[member[2] ?? ""];
    if (member[1] === undefined || tone === undefined) return uncovered(token);
    return property("NhaColors", `members.${member[1]}.${tone}`);
  }
  return property("NhaColors", kotlinName(name));
}

function spacingMapping(token: Token): KotlinMapping {
  const name = unprefixed(token);
  if (name.startsWith("space-") || phoneSizes.has(name))
    return property("NhaSpacing", kotlinName(name));
  if (webLayoutSizes.has(name))
    return notMapped("A web layout width: phone screens lay out by their own width.");
  return uncovered(token);
}

/** The scale's steps drop their prefix; a part's own corner is named after the part. */
function radiusMapping(token: Token): KotlinMapping {
  const part = /^([a-z]+)-radius$/.exec(unprefixed(token))?.[1];
  if (part !== undefined) return property("NhaRadius", part);
  return byPrefix("NhaRadius", "radius-", false)(token);
}

function shadowMapping(token: Token): KotlinMapping {
  const name = unprefixed(token);
  if (name === "shadow-halo") return notMapped("The focus ring draws ring-halo itself.");
  if (/^shadow-[a-z0-9]+$/.test(name)) return property("NhaShadows", name.slice("shadow-".length));
  return uncovered(token);
}

/** A token whose name starts with `prefix` is a property of `owner`, named in full or without the prefix. */
function byPrefix(owner: string, prefix: string, keepPrefix = true) {
  return (token: Token): KotlinMapping => {
    const name = unprefixed(token);
    if (!name.startsWith(prefix)) return uncovered(token);
    return property(owner, kotlinName(keepPrefix ? name : name.slice(prefix.length)));
  };
}

/** One mapping per token group; the Record type makes a new group in tokens.json a compile error here. */
const mappingByGroup: Readonly<Record<GroupKey, (token: Token) => KotlinMapping>> = {
  color: colorMapping,
  spacing: spacingMapping,
  radius: radiusMapping,
  shadow: shadowMapping,
  blur: () =>
    notMapped(
      "Compose blurs only the content it draws, not what lies behind a dialog's window, so the phone dims alone.",
    ),
  fontWeight: byPrefix("NhaFontWeight", "weight-"),
  fontSize: byPrefix("NhaFontSize", "text-"),
  lineHeight: byPrefix("NhaLineHeight", "leading-"),
  letterSpacing: byPrefix("NhaLetterSpacing", "tracking-"),
  borderWidth: byPrefix("NhaBorderWidth", "border-width"),
  duration: byPrefix("NhaDuration", "duration-"),
  easing: byPrefix("NhaEasing", "ease-"),
  scale: byPrefix("NhaScale", "press-scale"),
  zIndex: () =>
    notMapped(
      "Compose draws siblings in order and popups in their own windows, so z-index numbers have no meaning.",
    ),
};

export function kotlinMappingOf(group: GroupKey, token: Token): KotlinMapping {
  return mappingByGroup[group](token);
}
