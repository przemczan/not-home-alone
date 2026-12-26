/**
 * Writes the brand's static files into src/brand: the logo files copied as they are from
 * docs/design-system/logo/, and, from the mark's drawing (src/brand/mark.ts) and the `muted`
 * and `indicator` tokens, the favicon, the app icon and its PNGs for the places that take no SVG.
 * The files are committed; run this again whenever the logo files, the mark or its tokens change.
 *
 *   node scripts/render-brand-icons.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { MARK_CORNER_RADIUS, MARK_SIZE, MARK_VIEW_BOX, mark } from "../src/brand/mark.ts";
import { PRODUCT_NAME } from "../src/brand/product-name.ts";
import { loadTokenSource, resolveValue } from "./token-source.ts";

const brand = new URL("../src/brand/", import.meta.url);
/** The agreed logo files (docs/design-system/spec.md#logo). */
export const logoSource = new URL("../../../docs/design-system/logo/", import.meta.url);

/** The logo's files (docs/design-system/decisions/0018-two-tone-logo.md). */
export const currentLogoFiles = [
  "nothomealone-logo-light.svg",
  "nothomealone-logo-dark.svg",
  "nothomealone-icon-light.svg",
  "nothomealone-icon-dark.svg",
] as const;

/** The earlier logo's files, which the mobile app's drawables are made from (build-mobile-icons.ts). */
export const mobileLogoFiles = [
  "logo-mark-light.svg",
  "logo-mark-dark.svg",
  "logo-full-light.svg",
  "logo-full-dark.svg",
] as const;

/** The logo files, copied byte for byte from docs/design-system/logo/. */
export const logoFiles = [...currentLogoFiles, ...mobileLogoFiles] as const;

/** How much of the icon the roof and dots fill, so they stay inside a launcher's safe zone. */
export const APP_ICON_SCALE = 0.75;

type Theme = "light" | "dark";

/** The colours the mark reads from the tokens, in one theme, lower-case as in the logo files. */
export interface MarkColours {
  readonly square: string;
  readonly accent: string;
}

export function markColours(theme: Theme): MarkColours {
  const source = loadTokenSource();
  return {
    square: resolveValue(source, "nha-muted", theme).toLowerCase(),
    accent: resolveValue(source, "nha-indicator", theme).toLowerCase(),
  };
}

/** The roof and the dots, as in the logo files. */
function drawingElements(accent: string): string[] {
  const { roof, roofWidth, dots } = mark;
  return [
    `<path d="${roof}" fill="none" stroke="${accent}" stroke-width="${roofWidth}" stroke-linecap="round" stroke-linejoin="round"/>`,
    ...dots.map(({ cx, cy, r }) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${accent}"/>`),
  ];
}

function svgDocument(body: readonly string[]): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${MARK_VIEW_BOX}" role="img" aria-label="${PRODUCT_NAME}">`,
    ...body.map((line) => `  ${line}`),
    "</svg>",
    "",
  ].join("\n");
}

/**
 * The favicon: the mark, its square switched to the dark one through `prefers-color-scheme`, since
 * a favicon can't read the page's theme.
 */
function faviconSvg(light: MarkColours, dark: MarkColours): string {
  return svgDocument([
    "<style>",
    `  .square { fill: ${light.square}; }`,
    "  @media (prefers-color-scheme: dark) {",
    `    .square { fill: ${dark.square}; }`,
    "  }",
    "</style>",
    `<rect class="square" width="${MARK_SIZE}" height="${MARK_SIZE}" rx="${MARK_CORNER_RADIUS}"/>`,
    ...drawingElements(light.accent),
  ]);
}

/**
 * The app icon: the square fills it (launchers and iOS cut their own shape), and the roof and dots
 * are scaled about the centre so they stay inside the safe zone.
 */
function appIconSvg(colours: MarkColours): string {
  const centre = MARK_SIZE / 2;
  return svgDocument([
    `<rect width="${MARK_SIZE}" height="${MARK_SIZE}" fill="${colours.square}"/>`,
    `<g transform="translate(${centre} ${centre}) scale(${APP_ICON_SCALE}) translate(${-centre} ${-centre})">`,
    ...drawingElements(colours.accent).map((line) => `  ${line}`),
    "</g>",
  ]);
}

export interface BrandFile {
  /** Its name in src/brand. */
  readonly file: string;
  readonly contents: string;
}

/** The logo files as docs/design-system/logo/ holds them. */
export function logoCopies(): { readonly file: string; readonly contents: Buffer }[] {
  return logoFiles.map((file) => ({ file, contents: readFileSync(new URL(file, logoSource)) }));
}

/** The SVG files this script draws. */
export function brandSvgs(): BrandFile[] {
  const light = markColours("light");
  const dark = markColours("dark");
  return [
    { file: "favicon.svg", contents: faviconSvg(light, dark) },
    { file: "app-icon.svg", contents: appIconSvg(light) },
  ];
}

export interface BrandIcon {
  /** The PNG it writes, relative to src/brand. */
  readonly output: string;
  /** Width and height, in px. */
  readonly size: number;
}

/** The PNG icons, each drawn from app-icon.svg. */
export const brandIcons: readonly BrandIcon[] = [
  { output: "apple-touch-icon.png", size: 180 },
  { output: "icon-192.png", size: 192 },
  { output: "icon-512.png", size: 512 },
  {
    output: "../../../../apps/mobile/iosApp/App/Assets.xcassets/AppIcon.appiconset/AppIcon.png",
    size: 1024,
  },
];

/** Draws one icon as PNG bytes from app-icon.svg as `brandSvgs()` makes it. */
export function renderIcon(icon: BrandIcon): Buffer {
  const appIcon = brandSvgs().find(({ file }) => file === "app-icon.svg");
  if (appIcon === undefined) throw new Error("brandSvgs() made no app-icon.svg");
  const resvg = new Resvg(appIcon.contents, { fitTo: { mode: "width", value: icon.size } });
  return resvg.render().asPng();
}

function write(file: string, contents: string | Buffer): void {
  const target = new URL(file, brand);
  writeFileSync(target, contents);
  console.log(`wrote ${fileURLToPath(target)}`);
}

function main(): void {
  for (const { file, contents } of logoCopies()) write(file, contents);
  for (const { file, contents } of brandSvgs()) write(file, contents);
  for (const icon of brandIcons) write(icon.output, renderIcon(icon));
}

if (import.meta.main) {
  main();
}
