// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { compile } from "tailwindcss";
import { describe, expect, it } from "vitest";
import {
  exposures,
  kotlinHeader,
  kotlinMappings,
  outputs,
  renderThemeCss,
  renderTokensKt,
  staleOutputs,
} from "./build-tokens.ts";
import { kotlinMappingOf, type KotlinMapping } from "./kotlin-mapping.ts";
import { exposureOf, type Exposure } from "./theme-mapping.ts";
import { allTokens, loadTokenSource, typeStyles } from "./token-source.ts";

const source = loadTokenSource();
const tokensCss = readFileSync(
  fileURLToPath(new URL("../src/tokens.css", import.meta.url)),
  "utf8",
);
const definedProperties = new Set(
  Array.from(tokensCss.matchAll(/^\s*(--[a-z0-9-]+):/gm), (match) => match[1] ?? ""),
);

/** The characters a TrueType font draws, from the format 4 table of its `cmap`. */
function charactersOf(font: Buffer): Set<string> {
  const tables = Array.from({ length: font.readUInt16BE(4) }, (_, index) => 12 + index * 16);
  const record = tables.find((at) => font.toString("latin1", at, at + 4) === "cmap");
  if (record === undefined) throw new Error("The font has no cmap.");
  const cmap = font.readUInt32BE(record + 8);
  const subtable = Array.from(
    { length: font.readUInt16BE(cmap + 2) },
    (_, index) => cmap + font.readUInt32BE(cmap + 8 + index * 8),
  ).find((at) => font.readUInt16BE(at) === 4);
  if (subtable === undefined) throw new Error("The font's cmap has no format 4 table.");
  const segmentBytes = font.readUInt16BE(subtable + 6);
  const characters = new Set<string>();
  for (let offset = 0; offset < segmentBytes; offset += 2) {
    const last = font.readUInt16BE(subtable + 14 + offset);
    const first = font.readUInt16BE(subtable + 16 + segmentBytes + offset);
    for (let code = first; code <= last; code += 1) characters.add(String.fromCharCode(code));
  }
  return characters;
}

/**
 * The tokens decision 0015 names (docs/design-system/decisions/0015-redesign-direction.md): its
 * colour table, the radius scale, elevation, motion and field widths.
 */
const DECISION_0015_TOKENS = [
  "--nha-background",
  "--nha-foreground",
  "--nha-card",
  "--nha-popover",
  "--nha-muted",
  "--nha-muted-foreground",
  "--nha-subtle-foreground",
  "--nha-accent",
  "--nha-accent-pressed",
  "--nha-primary",
  "--nha-primary-hover",
  "--nha-primary-pressed",
  "--nha-secondary",
  "--nha-destructive",
  "--nha-destructive-text",
  "--nha-destructive-subtle",
  "--nha-destructive-border",
  "--nha-border",
  "--nha-border-strong",
  "--nha-input",
  "--nha-ring",
  "--nha-ring-halo",
  "--nha-brand",
  "--nha-brand-subtle",
  "--nha-brand-subtle-foreground",
  "--nha-indicator",
  "--nha-overlay",
  ...["red", "orange", "yellow", "green", "teal", "blue", "violet", "pink"].map(
    (colour) => `--nha-member-${colour}-foreground`,
  ),
  ...["xs", "sm", "md", "lg", "xl", "full"].map((step) => `--nha-radius-${step}`),
  ...["xs", "sm", "md", "lg"].map((step) => `--nha-shadow-${step}`),
  ...["instant", "fast", "base", "slow", "exit"].map((step) => `--nha-duration-${step}`),
  ...["out", "in-out", "in", "sheet"].map((step) => `--nha-ease-${step}`),
  "--nha-press-scale",
  ...["xs", "sm", "md", "lg"].map((step) => `--nha-field-${step}`),
  "--nha-form-max",
  "--nha-aside-width",
  "--nha-content-narrow",
  "--nha-content-max",
];

/** A theme variable or utility with a valid name, or not exposed with a reason. */
function isMapped(exposure: Exposure): boolean {
  if (exposure.kind === "theme") return /^--[a-z0-9-]+$/.test(exposure.variable);
  if (exposure.kind === "utility")
    return /^[a-z0-9-]+$/.test(exposure.utility) && exposure.property !== "";
  return exposure.reason.trim() !== "";
}

/** A Kotlin property with a valid owner and name, or not mapped with a reason. */
function isMappedToKotlin(mapping: KotlinMapping): boolean {
  if (mapping.kind === "kotlin")
    return (
      /^Nha[A-Za-z]+$/.test(mapping.owner) &&
      /^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)*$/.test(mapping.property)
    );
  return mapping.reason.trim() !== "";
}

/** Reads the repository's files, with one change in the file `suffix` names, made by `change`. */
function driftedIn(suffix: string, change: (bytes: Buffer) => Buffer) {
  return (path: string): Buffer => {
    const bytes = readFileSync(path);
    return path.endsWith(suffix) ? change(bytes) : bytes;
  };
}

function replaced(from: string, to: string) {
  return (bytes: Buffer) => Buffer.from(bytes.toString("utf8").replace(from, to));
}

async function generatedThemeCss(): Promise<string> {
  const theme = (await outputs(source)).find((output) => output.path.endsWith("theme.css"));
  if (typeof theme?.expected !== "string")
    throw new Error("The generator has no theme.css output.");
  return theme.expected;
}

describe("build-tokens", () => {
  it("generates the committed theme.css", async () => {
    await expect(await generatedThemeCss()).toMatchFileSnapshot("__snapshots__/theme.css.snap");
  });

  it("maps every source token, or says why it isn't exposed", () => {
    const mapped = exposures(source);
    expect(mapped.map(({ token }) => token.name).toSorted()).toEqual(
      allTokens(source)
        .map((token) => token.name)
        .toSorted(),
    );
    const unmapped = mapped
      .filter(({ exposure }) => !isMapped(exposure))
      .map(({ token }) => token.name);
    expect(unmapped).toEqual([]);
  });

  it("refuses a token no mapping covers", () => {
    expect(() =>
      exposureOf("fontWeight", {
        name: "nha-weight-black",
        value: "900",
        usage: "Not a real token.",
      }),
    ).toThrow(/weight-black/);
  });

  it("defines every token decision 0015 names in tokens.css", () => {
    const missing = DECISION_0015_TOKENS.filter((name) => !definedProperties.has(name));
    expect(missing).toEqual([]);
  });

  it("prefixes every custom property of tokens.css and every token of tokens.json with nha-", () => {
    expect([...definedProperties].filter((name) => !name.startsWith("--nha-"))).toEqual([]);
    expect(allTokens(source).filter((token) => !token.name.startsWith("nha-"))).toEqual([]);
  });

  it("refers in theme.css only to the nha- custom properties", () => {
    const referenced = Array.from(
      renderThemeCss(source).matchAll(/var\((--[a-z0-9-]+)\)/g),
      (match) => match[1] ?? "",
    );
    expect(referenced.filter((name) => !name.startsWith("--nha-"))).toEqual([]);
  });

  it("drops the radius roles for the one scale", () => {
    expect(definedProperties.has("--nha-radius-control")).toBe(false);
    expect(definedProperties.has("--nha-radius-card")).toBe(false);
    expect(tokensCss).not.toMatch(/--radius-(control|card)\b/);
  });

  it("--check passes on the repository's files", async () => {
    expect(await staleOutputs()).toEqual([]);
  });

  it("--check fails when a generated file drifts", async () => {
    const drifted = driftedIn(
      "tokens.css",
      replaced("--nha-indicator:", "--nha-indicator-drifted:"),
    );
    const stale = await staleOutputs(undefined, drifted);
    expect(stale).toHaveLength(1);
    expect(stale[0]).toMatch(/src[\\/]tokens\.css$/);
  });

  it("--check fails when Tokens.kt drifts", async () => {
    const drifted = driftedIn(
      "Tokens.kt",
      replaced("val space4: Dp = 16.dp", "val space4: Dp = 15.dp"),
    );
    const stale = await staleOutputs(undefined, drifted);
    expect(stale).toHaveLength(1);
    expect(stale[0]).toMatch(/ui[\\/]theme[\\/]Tokens\.kt$/);
  });

  it("--check fails when a font's bytes drift", async () => {
    const drifted = driftedIn("geist_mono.ttf", (bytes) => {
      const changed = Buffer.from(bytes);
      changed[changed.length - 1] = (changed.at(-1) ?? 0) ^ 0xff;
      return changed;
    });
    const stale = await staleOutputs(undefined, drifted);
    expect(stale).toHaveLength(1);
    expect(stale[0]).toMatch(/composeResources[\\/]font[\\/]geist_mono\.ttf$/);
  });

  it("maps every source token to Kotlin, or says why it isn't mapped", () => {
    const mapped = kotlinMappings(source);
    expect(mapped.map(({ token }) => token.name).toSorted()).toEqual(
      allTokens(source)
        .map((token) => token.name)
        .toSorted(),
    );
    const unmapped = mapped
      .filter(({ mapping }) => !isMappedToKotlin(mapping))
      .map(({ token }) => token.name);
    expect(unmapped).toEqual([]);
  });

  it("refuses a token no Kotlin mapping covers", () => {
    expect(() =>
      kotlinMappingOf("spacing", { name: "nha-gutter", value: "24px", usage: "Not a real token." }),
    ).toThrow(/gutter/);
  });

  it("writes Tokens.kt with the generated header first, within ktlint's line length", () => {
    const lines = renderTokensKt(source).split("\n");
    expect(lines[0]).toBe(kotlinHeader);
    expect(lines.filter((line) => line.length > 140)).toEqual([]);
  });

  it("writes the fonts as variable TrueType fonts, the same bytes on every run", async () => {
    const [first, second] = await Promise.all([outputs(source), outputs(source)]);
    const fonts = (first ?? []).filter((output) => output.path.endsWith(".ttf"));
    expect(fonts.map(({ path }) => path.split(/[\\/]/).at(-1))).toEqual([
      "geist.ttf",
      "geist_mono.ttf",
    ]);
    for (const { path, expected } of fonts) {
      if (typeof expected === "string") throw new Error(`${path} is text.`);
      const bytes = Buffer.from(expected);
      expect(bytes.subarray(0, 4).toString("hex")).toBe("00010000");
      expect(bytes.includes("fvar")).toBe(true);
      expect(second?.find((output) => output.path === path)?.expected).toEqual(expected);
    }
  });

  it("draws every Polish letter in both fonts", async () => {
    const polishLetters = Array.from("ąćęłńóśźżĄĆĘŁŃÓŚŹŻ");
    const fonts = (await outputs(source)).filter((output) => output.path.endsWith(".ttf"));
    expect(fonts).toHaveLength(2);
    for (const { expected } of fonts) {
      const characters = charactersOf(Buffer.from(expected));
      expect(polishLetters.filter((letter) => !characters.has(letter))).toEqual([]);
    }
  });

  it("writes the dark variant, the type utilities and the animations, and nothing of the source brand", () => {
    const css = renderThemeCss(source);
    expect(css).toContain("@custom-variant dark");
    for (const style of typeStyles(source)) expect(css).toContain(`@utility type-${style.name} {`);
    expect(css).toContain("@keyframes nha-spin");
    expect(css).toContain("@keyframes nha-ping");
    // Spelled in two parts so the repository's brand check doesn't flag this test itself.
    expect(css).not.toContain(["nn", "s-"].join(""));
  });

  it("lets a weight, family, line height or tracking class win over the type role beside it", async () => {
    const typeUtilities = renderThemeCss(source).match(/@utility type-[^}]*\}/g) ?? [];
    const compiled = await compile(
      `@theme { --font-weight-semibold: 600; --font-mono: mono; --tracking-tight: -1px; }
      ${typeUtilities.join("\n")}
      @tailwind utilities;`,
    );
    const winners = ["font-semibold", "font-mono", "leading-none", "tracking-tight"];
    const roles = typeStyles(source).map((style) => `type-${style.name}`);
    const inOrder = Array.from(
      compiled.build([...winners, ...roles]).matchAll(/^\.([a-z-]+) \{/gm),
      (match) => match[1],
    );
    expect(inOrder).toHaveLength(winners.length + roles.length);
    expect(new Set(inOrder.slice(0, roles.length))).toEqual(new Set(roles));
  });
});
