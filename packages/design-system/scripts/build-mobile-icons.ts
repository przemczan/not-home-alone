/**
 * Writes the native app's vector drawables into apps/mobile/shared's composeResources/drawable/:
 * `ic_<name>.xml` for every Lucide icon the app's Kotlin code uses (`Res.drawable.ic_<name>` or its
 * import, under shared/src and androidApp/src), drawn from the lucide-react this package pins with the
 * web's stroke, and `logo_*.xml` from the logo files in src/brand. It writes the logo's mark for the
 * iPhone app's own code too, into the LogoMark image set of apps/mobile/iosApp, and the app's
 * NOTICE.md, which names that lucide-react version and carries its licence.
 * The outputs are committed; `--check` fails when one differs, is missing, or when the drawable
 * folder holds an `ic_*.xml` or `logo_*.xml` the script wouldn't write.
 *
 *   node scripts/build-mobile-icons.ts           write the files
 *   node scripts/build-mobile-icons.ts --check   exit 1 if any is out of date
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { format, resolveConfig } from "prettier";

const packageRoot = new URL("../", import.meta.url);
const repoRoot = new URL("../../", packageRoot);
const shared = new URL("apps/mobile/shared/", repoRoot);
const drawable = new URL("src/commonMain/composeResources/drawable/", shared);
const iosLogoMark = new URL("apps/mobile/iosApp/App/Assets.xcassets/LogoMark.imageset/", repoRoot);
const brand = new URL("src/brand/", packageRoot);

/** The source folders whose Kotlin names the icons the app draws. */
const appSources = ["apps/mobile/shared/src/", "apps/mobile/androidApp/src/"];
const scriptPath = "packages/design-system/scripts/build-mobile-icons.ts";

/** The web's Icon stroke (src/components/Icon/Icon.tsx). */
export const ICON_STROKE_WIDTH = 1.75;
const ICON_SIZE = 24;
/** Opaque black: the app tints the icon. */
const ICON_COLOUR = "#FF000000";
const NO_COLOUR = "#00000000";

/** The logo files in src/brand, with the drawable each becomes. */
export const logoFiles = [
  "logo-mark-light.svg",
  "logo-mark-dark.svg",
  "logo-full-light.svg",
  "logo-full-dark.svg",
] as const;

/** Up to 3 decimals, trailing zeros trimmed, never `-0`. */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) throw new Error(`Can't write ${value} in a drawable.`);
  const rounded = Number(value.toFixed(3));
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

function numbers(...values: number[]): string {
  return values.map(formatNumber).join(" ");
}

/** The resource name of an icon: `ic_` and its Lucide name, dashes as underscores. */
function iconResource(name: string): string {
  return `ic_${name.replaceAll("-", "_")}`;
}

function logoResource(file: string): string {
  return file.replace(/\.svg$/, "").replaceAll("-", "_");
}

// --- Geometry -----------------------------------------------------------------------------------

function ellipsePath(cx: number, cy: number, rx: number, ry: number): string {
  const arc = (x: number) => `A${numbers(rx, ry)} 0 1 1 ${numbers(x, cy)}`;
  return `M${numbers(cx + rx, cy)}${arc(cx - rx)}${arc(cx + rx)}Z`;
}

/** A rect as SVG draws it: one of rx/ry stands for both when the other is missing, each clamped to half the side. */
function rectPath(
  x: number,
  y: number,
  width: number,
  height: number,
  rxGiven: number | undefined,
  ryGiven: number | undefined,
): string {
  const rx = Math.min(rxGiven ?? ryGiven ?? 0, width / 2);
  const ry = Math.min(ryGiven ?? rxGiven ?? 0, height / 2);
  const right = x + width;
  const bottom = y + height;
  if (rx <= 0 || ry <= 0)
    return `M${numbers(x, y)}H${numbers(right)}V${numbers(bottom)}H${numbers(x)}Z`;
  const arc = (toX: number, toY: number) => `A${numbers(rx, ry)} 0 0 1 ${numbers(toX, toY)}`;
  return [
    `M${numbers(x + rx, y)}`,
    `H${numbers(right - rx)}`,
    arc(right, y + ry),
    `V${numbers(bottom - ry)}`,
    arc(right - rx, bottom),
    `H${numbers(x + rx)}`,
    arc(x, bottom - ry),
    `V${numbers(y + ry)}`,
    arc(x + rx, y),
    "Z",
  ].join("");
}

function pointsPath(points: string, closed: boolean): string {
  const values = points
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (values.length < 4 || values.length % 2 !== 0 || values.some(Number.isNaN))
    throw new Error(`Can't read the points "${points}".`);
  const pairs: string[] = [];
  for (let index = 0; index < values.length; index += 2)
    pairs.push(numbers(values[index] ?? 0, values[index + 1] ?? 0));
  return `M${pairs.join("L")}${closed ? "Z" : ""}`;
}

const commandArgs: Readonly<Record<string, number>> = {
  m: 2,
  l: 2,
  h: 1,
  v: 1,
  c: 6,
  s: 4,
  q: 4,
  t: 2,
  a: 7,
  z: 0,
};

/**
 * Path data as it is, but with a space after each arc flag that runs into the next number, as in
 * Lucide's `a4 4 0 010 8`: SVG reads that as flags 0 and 1 then 0, a vector drawable parser
 * may not. It throws on anything that isn't path data.
 */
export function spacedArcFlags(d: string): string {
  let out = "";
  let command = "";
  let argument = 0;
  let index = 0;
  while (index < d.length) {
    const char = d[index] ?? "";
    if (/[\s,]/.test(char)) {
      out += char;
      index += 1;
    } else if (/[a-zA-Z]/.test(char)) {
      if (commandArgs[char.toLowerCase()] === undefined)
        throw new Error(`Bad path command ${char} in "${d}".`);
      command = char.toLowerCase();
      argument = 0;
      out += char;
      index += 1;
    } else {
      if (command === "" || command === "z") throw new Error(`A number with no command in "${d}".`);
      const flag = command === "a" && (argument % 7 === 3 || argument % 7 === 4);
      const token = flag
        ? /^[01]/.exec(d.slice(index))?.[0]
        : /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/.exec(d.slice(index))?.[0];
      if (token === undefined) throw new Error(`Can't read the path data "${d}" at ${index}.`);
      index += token.length;
      out += token;
      if (flag && /[.\d]/.test(d[index] ?? "")) out += " ";
      argument += 1;
    }
  }
  return out;
}

type Attributes = Readonly<Record<string, string>>;

/** The attributes each shape may have; anything else would draw wrong, so it throws. */
const geometry: Readonly<Record<string, readonly string[]>> = {
  path: ["d"],
  circle: ["cx", "cy", "r"],
  ellipse: ["cx", "cy", "rx", "ry"],
  rect: ["x", "y", "width", "height", "rx", "ry"],
  line: ["x1", "y1", "x2", "y2"],
  polyline: ["points"],
  polygon: ["points"],
};

function optionalNumber(attributes: Attributes, name: string): number | undefined {
  const text = attributes[name];
  if (text === undefined) return undefined;
  const value = Number(text);
  if (text.trim() === "" || Number.isNaN(value))
    throw new Error(`${name}="${text}" isn't a number.`);
  return value;
}

function requiredNumber(attributes: Attributes, name: string): number {
  const value = optionalNumber(attributes, name);
  if (value === undefined) throw new Error(`The shape has no ${name}.`);
  return value;
}

/** A shape's outline as path data: a path's `d` as it is (arc flags spaced), any other shape converted exactly. */
export function pathData(tag: string, attributes: Attributes): string {
  const at = (name: string) => requiredNumber(attributes, name);
  switch (tag) {
    case "path": {
      const d = attributes["d"];
      if (d === undefined || d.trim() === "") throw new Error("A path has no d.");
      return spacedArcFlags(d);
    }
    case "circle":
      return ellipsePath(at("cx"), at("cy"), at("r"), at("r"));
    case "ellipse":
      return ellipsePath(at("cx"), at("cy"), at("rx"), at("ry"));
    case "rect":
      return rectPath(
        optionalNumber(attributes, "x") ?? 0,
        optionalNumber(attributes, "y") ?? 0,
        at("width"),
        at("height"),
        optionalNumber(attributes, "rx"),
        optionalNumber(attributes, "ry"),
      );
    case "line":
      return `M${numbers(at("x1"), at("y1"))}L${numbers(at("x2"), at("y2"))}`;
    case "polyline":
    case "polygon":
      return pointsPath(attributes["points"] ?? "", tag === "polygon");
    default:
      throw new Error(`Can't draw a <${tag}>.`);
  }
}

// --- Vector drawables ---------------------------------------------------------------------------

interface VectorPath {
  readonly pathData: string;
  readonly fillColor: string;
  readonly stroke?: {
    readonly color: string;
    readonly width: number;
    readonly lineCap: string;
    readonly lineJoin: string;
  };
}

interface Vector {
  readonly source: string;
  readonly width: number;
  readonly height: number;
  readonly paths: readonly VectorPath[];
}

function escapeXml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
}

function pathElement(path: VectorPath): string[] {
  const attributes = [
    `android:pathData="${escapeXml(path.pathData)}"`,
    `android:fillColor="${path.fillColor}"`,
  ];
  if (path.stroke !== undefined)
    attributes.push(
      `android:strokeColor="${path.stroke.color}"`,
      `android:strokeWidth="${formatNumber(path.stroke.width)}"`,
      `android:strokeLineCap="${path.stroke.lineCap}"`,
      `android:strokeLineJoin="${path.stroke.lineJoin}"`,
    );
  return ["    <path", ...attributes.map((line) => `        ${line}`)].map((line, index, all) =>
    index === all.length - 1 ? `${line} />` : line,
  );
}

export function renderVector(vector: Vector): string {
  if (vector.source.includes("--"))
    throw new Error(`"${vector.source}" can't go in an XML comment.`);
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    `<!-- Generated by ${scriptPath} from ${vector.source}. Do not edit by hand. -->`,
    '<vector xmlns:android="http://schemas.android.com/apk/res/android"',
    `    android:width="${formatNumber(vector.width)}dp"`,
    `    android:height="${formatNumber(vector.height)}dp"`,
    `    android:viewportWidth="${formatNumber(vector.width)}"`,
    `    android:viewportHeight="${formatNumber(vector.height)}">`,
    ...vector.paths.flatMap(pathElement),
    "</vector>",
    "",
  ].join("\n");
}

// --- Lucide icons -------------------------------------------------------------------------------

/** The icon names Kotlin sources use as `ic_<name>` resources, as Lucide writes them, sorted. */
export function usedIcons(sources: readonly string[]): string[] {
  // Not `R.drawable.ic_…`: those are Android resources of the app's own.
  const names = sources.flatMap((source) =>
    Array.from(source.matchAll(/\b(?:Res\.drawable|resources)\.ic_([a-z0-9_]+)/g), (match) =>
      (match[1] ?? "").replaceAll("_", "-"),
    ),
  );
  if (names.length === 0) throw new Error("The app's Kotlin uses no `ic_` resource.");
  return [...new Set(names)].toSorted();
}

function kotlinSources(): string[] {
  return appSources.flatMap((path) => {
    const folder = fileURLToPath(new URL(path, repoRoot));
    return readdirSync(folder, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".kt"))
      .map((file) => readFileSync(join(folder, file), "utf8"));
  });
}

const lucideRoot = dirname(
  createRequire(import.meta.url).resolve("lucide-react/package.json", {
    paths: [fileURLToPath(packageRoot)],
  }),
);

function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null;
}

/** An icon module's file in lucide-react's ES build. */
function lucideIconFile(icon: string): string {
  return join(lucideRoot, "dist", "esm", "icons", `${icon}.mjs`);
}

export function lucideVersion(): string {
  const manifest: unknown = JSON.parse(readFileSync(join(lucideRoot, "package.json"), "utf8"));
  const version = isObject(manifest) ? manifest["version"] : undefined;
  if (typeof version !== "string") throw new Error("lucide-react's package.json has no version.");
  return version;
}

type IconNode = readonly (readonly [string, Attributes])[];

interface LucideIcon {
  /** Its name in Lucide, which an old name the app uses (an alias) leads to. */
  readonly name: string;
  readonly node: IconNode;
}

/**
 * Reads an icon's node list from lucide-react's dist/esm/icons/<name>.mjs. An old name (such as
 * `circle-alert`, now `circle-exclamation-point`) is a file that only re-exports the icon it was
 * renamed to; that file is read instead, as lucide-react itself does.
 */
export async function lucideIcon(name: string): Promise<LucideIcon> {
  let text: string;
  try {
    text = readFileSync(lucideIconFile(name), "utf8");
  } catch {
    throw new Error(
      `"${name}" in the app's code isn't an icon of lucide-react ${lucideVersion()}.`,
    );
  }
  const renamed = /export \{ default \} from '\.\/([a-z0-9-]+)\.mjs';/.exec(text)?.[1];
  const module: unknown = await import(pathToFileURL(lucideIconFile(renamed ?? name)).href);
  // lucide-react exports each icon's data under this name.
  const data = isObject(module) ? module["__iconData"] : undefined;
  if (!isObject(data) || typeof data["name"] !== "string" || !Array.isArray(data["node"]))
    throw new Error(`lucide-react's ${name}.mjs has no __iconData: its layout changed.`);
  if (data["size"] !== ICON_SIZE) throw new Error(`Lucide's ${name} isn't ${ICON_SIZE}px.`);
  return { name: data["name"], node: data["node"] as IconNode };
}

/** One Lucide shape, stroked as the web's Icon strokes it; a shape Lucide fills keeps its fill. */
function iconPath(icon: string, [tag, attributes]: readonly [string, Attributes]): VectorPath {
  const allowed = geometry[tag];
  if (allowed === undefined)
    throw new Error(`Lucide's ${icon} has a <${tag}>, which this can't draw.`);
  for (const name of Object.keys(attributes))
    if (name !== "key" && name !== "fill" && !allowed.includes(name))
      throw new Error(`Lucide's ${icon} has a <${tag}> with ${name}, which this can't draw.`);
  const fill = attributes["fill"];
  if (fill !== undefined && fill !== "currentColor" && fill !== "none")
    throw new Error(`Lucide's ${icon} has fill="${fill}", which this can't draw.`);
  return {
    pathData: pathData(tag, attributes),
    fillColor: fill === "currentColor" ? ICON_COLOUR : NO_COLOUR,
    stroke: {
      color: ICON_COLOUR,
      width: ICON_STROKE_WIDTH,
      lineCap: "round",
      lineJoin: "round",
    },
  };
}

export async function iconVector(name: string, version: string): Promise<Vector> {
  const icon = await lucideIcon(name);
  const renamed = icon.name === name ? "" : ` (now named ${icon.name})`;
  return {
    source: `lucide-react ${version} icon ${name}${renamed}`,
    width: ICON_SIZE,
    height: ICON_SIZE,
    paths: icon.node.map((shape) => iconPath(name, shape)),
  };
}

// --- Logos --------------------------------------------------------------------------------------

const logoRootAttributes = ["xmlns", "viewBox", "role", "aria-label"];
const logoPaintAttributes = ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin"];
const logoShapes: Readonly<Record<string, readonly string[]>> = {
  rect: ["x", "y", "width", "height", "rx", "ry"],
  path: ["d"],
  circle: ["cx", "cy", "r"],
};

function attributesOf(text: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const rest = text.replace(/\s*([a-zA-Z:-]+)="([^"]*)"/g, (_, name: string, value: string) => {
    attributes[name] = value;
    return "";
  });
  if (rest.trim() !== "") throw new Error(`Can't read the attributes "${text.trim()}".`);
  return attributes;
}

/** `#rrggbb` (or `#rgb`) as an opaque Android colour, `#FFRRGGBB`. */
function androidColour(colour: string, where: string): string {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(colour)?.[1];
  if (hex === undefined) throw new Error(`${where}: can't draw the colour "${colour}".`);
  const full = hex.length === 3 ? hex.replaceAll(/./g, (digit) => digit + digit) : hex;
  return `#FF${full.toUpperCase()}`;
}

function oneOf(value: string | undefined, allowed: readonly string[], where: string): string {
  if (value === undefined || !allowed.includes(value))
    throw new Error(`${where}: "${value}" isn't one of ${allowed.join(", ")}.`);
  return value;
}

function logoPath(file: string, tag: string, attributes: Attributes): VectorPath {
  const where = `${file} <${tag}>`;
  const allowed = logoShapes[tag];
  if (allowed === undefined) throw new Error(`${file}: can't draw a <${tag}>.`);
  for (const name of Object.keys(attributes))
    if (!allowed.includes(name) && !logoPaintAttributes.includes(name))
      throw new Error(`${where}: can't draw ${name}="${attributes[name]}".`);
  const fill = attributes["fill"];
  if (fill === undefined) throw new Error(`${where} has no fill; give it one, or fill="none".`);
  const stroke = attributes["stroke"];
  if (stroke === undefined || stroke === "none") {
    for (const name of logoPaintAttributes.slice(2))
      if (attributes[name] !== undefined) throw new Error(`${where}: ${name} with no stroke.`);
  }
  return {
    pathData: pathData(tag, attributes),
    fillColor: fill === "none" ? NO_COLOUR : androidColour(fill, where),
    ...(stroke === undefined || stroke === "none"
      ? {}
      : {
          stroke: {
            color: androidColour(stroke, where),
            width: optionalNumber(attributes, "stroke-width") ?? 1,
            lineCap: oneOf(
              attributes["stroke-linecap"] ?? "butt",
              ["butt", "round", "square"],
              where,
            ),
            lineJoin: oneOf(
              attributes["stroke-linejoin"] ?? "miter",
              ["miter", "round", "bevel"],
              where,
            ),
          },
        }),
  };
}

/** A logo file as a drawable: just the shapes and paint the logo files use, else it throws. */
export function logoVector(file: string, svg: string): Vector {
  const tags = [...svg.matchAll(/<(\/?)([a-zA-Z]+)((?:\s+[a-zA-Z:-]+="[^"]*")*)\s*(\/?)>/g)];
  const between = svg
    .replace(/^<\?xml[^>]*\?>/, "")
    .replace(/<(\/?)([a-zA-Z]+)((?:\s+[a-zA-Z:-]+="[^"]*")*)\s*(\/?)>/g, "");
  if (between.trim() !== "")
    throw new Error(`${file}: can't read "${between.trim().slice(0, 40)}".`);
  const [open, ...rest] = tags;
  const close = rest.pop();
  if (open?.[2] !== "svg" || open[1] !== "" || close?.[2] !== "svg" || close[1] !== "/")
    throw new Error(`${file} isn't one <svg> element.`);
  const root = attributesOf(open[3] ?? "");
  for (const name of Object.keys(root))
    if (!logoRootAttributes.includes(name)) throw new Error(`${file}: <svg ${name}> isn't drawn.`);
  const viewBox = (root["viewBox"] ?? "")
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const [minX, minY, width, height] = viewBox;
  if (
    viewBox.length !== 4 ||
    minX !== 0 ||
    minY !== 0 ||
    width === undefined ||
    height === undefined
  )
    throw new Error(`${file}: the viewBox must be "0 0 <width> <height>".`);
  const paths = rest.map((tag) => {
    if (tag[1] !== "" || tag[4] !== "/")
      throw new Error(
        `${file}: <${tag[1]}${tag[2]}> isn't a shape on its own; groups aren't drawn.`,
      );
    return logoPath(file, tag[2] ?? "", attributesOf(tag[3] ?? ""));
  });
  return { source: `packages/design-system/src/brand/${file}`, width, height, paths };
}

/** The logo's mark as an image set of Xcode's, one file for each look of the phone. */
function iosLogoMarkOutputs(): Output[] {
  const contents = {
    images: [
      { filename: "logo-mark-light.svg", idiom: "universal" },
      {
        appearances: [{ appearance: "luminosity", value: "dark" }],
        filename: "logo-mark-dark.svg",
        idiom: "universal",
      },
    ],
    info: { author: "xcode", version: 1 },
    properties: { "preserves-vector-representation": true },
  };
  return [
    {
      path: fileURLToPath(new URL("Contents.json", iosLogoMark)),
      expected: `${JSON.stringify(contents, null, 2)}\n`,
    },
    ...contents.images.map(({ filename }) => ({
      path: fileURLToPath(new URL(filename, iosLogoMark)),
      expected: readFileSync(new URL(filename, brand), "utf8"),
    })),
  ];
}

// --- NOTICE.md ----------------------------------------------------------------------------------

export function renderNotice(version: string, licence: string): string {
  return [
    "# Third-party notices",
    "",
    "<!-- Generated by packages/design-system/scripts/build-mobile-icons.ts. Edit that script, then run `pnpm mobile-icons` in packages/design-system. -->",
    "",
    "The resources in `src/commonMain/composeResources/` that come from others, and under which licence.",
    "",
    "## Lucide",
    "",
    `The icons \`composeResources/drawable/ic_*.xml\` are generated from lucide-react ${version}`,
    "(Lucide Icons and Contributors, <https://lucide.dev>), under its licence, the ISC License, with",
    "the MIT License for the icons derived from Feather:",
    "",
    "```text",
    licence.trimEnd(),
    "```",
    "",
    "## Geist",
    "",
    "Geist and Geist Mono in `composeResources/font/` (The Geist Project Authors) are used under the",
    "SIL Open Font License, Version 1.1, in `composeResources/font/OFL.txt`.",
    "",
    "## The logo",
    "",
    "The logo drawables `composeResources/drawable/logo_*.xml` are NotHomeAlone's own mark (see",
    "`packages/design-system/src/brand/NOTICE.md`). The full logo draws the name in outlines of Geist",
    "SemiBold, under the SIL Open Font License, Version 1.1.",
    "",
  ].join("\n");
}

// --- Outputs ------------------------------------------------------------------------------------

export interface Output {
  readonly path: string;
  readonly expected: string;
}

/** Formats as the repo's Prettier config does, so `pnpm format:check` and `--check` agree. */
async function formatted(path: string, text: string): Promise<string> {
  const options = await resolveConfig(path);
  return format(text, { ...options, filepath: path });
}

function drawablePath(resource: string): string {
  return fileURLToPath(new URL(`${resource}.xml`, drawable));
}

/** The files the generator owns, with the text each should have. */
export async function outputs(): Promise<Output[]> {
  const version = lucideVersion();
  const names = usedIcons(kotlinSources());
  const icons = await Promise.all(
    names.map(async (name) => ({
      path: drawablePath(iconResource(name)),
      expected: renderVector(await iconVector(name, version)),
    })),
  );
  const logos = logoFiles.map((file) => ({
    path: drawablePath(logoResource(file)),
    expected: renderVector(logoVector(file, readFileSync(new URL(file, brand), "utf8"))),
  }));
  const noticePath = fileURLToPath(new URL("NOTICE.md", shared));
  const licence = readFileSync(join(lucideRoot, "LICENSE"), "utf8");
  const notice = {
    path: noticePath,
    expected: await formatted(noticePath, renderNotice(version, licence)),
  };
  return [...icons, ...logos, ...iosLogoMarkOutputs(), notice];
}

/** The drawables the script owns by their name: `ic_*.xml` and `logo_*.xml`. */
export function isOwnedDrawable(file: string): boolean {
  return /^(ic|logo)_.*\.xml$/.test(file);
}

function readOrEmpty(path: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return "";
  }
}

function listOrEmpty(folder: string): string[] {
  try {
    return readdirSync(folder);
  } catch {
    return [];
  }
}

/** The owned drawables in the folder that the script doesn't write; `list` gives a folder's files. */
export function extraDrawables(
  expected: readonly Output[],
  list: (folder: string) => readonly string[] = listOrEmpty,
): string[] {
  const folder = fileURLToPath(drawable);
  const written = new Set(expected.map((output) => output.path));
  return list(folder)
    .filter(isOwnedDrawable)
    .map((file) => join(folder, file))
    .filter((path) => !written.has(path))
    .toSorted();
}

/**
 * The outputs whose file differs from what the generator writes or is missing, then the stale
 * drawables; `read` and `list` give a file's text and a folder's files (tests pass their own).
 */
export async function staleOutputs(
  read: (path: string) => string = readOrEmpty,
  list: (folder: string) => readonly string[] = listOrEmpty,
): Promise<string[]> {
  const expected = await outputs();
  return [
    ...expected.filter((output) => read(output.path) !== output.expected).map(({ path }) => path),
    ...extraDrawables(expected, list),
  ];
}

async function main(argv: readonly string[]): Promise<number> {
  if (argv.includes("--check")) {
    const stale = await staleOutputs();
    for (const path of stale)
      console.error(
        `${path} is out of date with the app's code, lucide-react or src/brand: run \`pnpm mobile-icons\` in packages/design-system.`,
      );
    return stale.length === 0 ? 0 : 1;
  }
  const expected = await outputs();
  for (const folder of [drawable, iosLogoMark]) mkdirSync(folder, { recursive: true });
  for (const output of expected) writeFileSync(output.path, output.expected);
  for (const path of extraDrawables(expected)) {
    rmSync(path);
    console.log(`removed ${path}`);
  }
  console.log(`wrote ${expected.length} files`);
  return 0;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
