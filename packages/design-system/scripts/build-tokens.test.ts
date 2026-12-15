// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { exposures, outputs, renderThemeCss, staleOutputs } from "./build-tokens.ts";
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

/** Reads the repository's files, with one change in tokens.css: a renamed variable. */
function drifted(path: string): string {
  const text = readFileSync(path, "utf8");
  return path.endsWith("tokens.css")
    ? text.replace("--nha-indicator:", "--nha-indicator-drifted:")
    : text;
}

async function generatedThemeCss(): Promise<string> {
  const theme = (await outputs(source)).find((output) => output.path.endsWith("theme.css"));
  if (theme === undefined) throw new Error("The generator has no theme.css output.");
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
    const stale = await staleOutputs(undefined, drifted);
    expect(stale).toHaveLength(1);
    expect(stale[0]).toMatch(/src[\\/]tokens\.css$/);
  });

  it("writes the dark variant, the type utilities and the spinner, and nothing of the source brand", () => {
    const css = renderThemeCss(source);
    expect(css).toContain("@custom-variant dark");
    for (const style of typeStyles(source)) expect(css).toContain(`@utility type-${style.name} {`);
    expect(css).toContain("@keyframes nha-spin");
    // Spelled in two parts so the repository's brand check doesn't flag this test itself.
    expect(css).not.toContain(["nn", "s-"].join(""));
  });
});
