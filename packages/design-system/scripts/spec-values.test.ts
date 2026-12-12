// @vitest-environment node
import { describe, expect, it } from "vitest";
import { radiusRoles } from "./theme-mapping.ts";
import { loadTokenSource, resolveValue, typeStyles } from "./token-source.ts";

/**
 * The values docs/design-system/spec.md sets, so an edit to tokens.json can't drift from it:
 * Colours, Sizes and Tone and look › Corners.
 */
const source = loadTokenSource();

/** spec.md › Colours, alias by alias, as [light, dark]. */
const SPEC_COLOURS: Readonly<Record<string, readonly [string, string]>> = {
  accent: ["#f23d0f", "#f23d0f"],
  "accent-fill": ["#cc2f07", "#cc2f07"],
  "fg-on-accent": ["#ffffff", "#ffffff"],
  "accent-subtle": ["#fff2ed", "rgba(242, 61, 15, 0.16)"],
  "accent-subtle-fg": ["#9e2406", "#ff9370"],
  bg: ["#f4f4f2", "#0f0f0e"],
  surface: ["#ffffff", "#181817"],
  "fg-1": ["#0f0f0e", "#f4f4f2"],
  "fg-2": ["#50504c", "#b1b1ab"],
  "fg-3": ["#6b6b66", "#8a8a84"],
  border: ["#dededa", "#262624"],
  "border-control": ["#8a8a84", "#6b6b66"],
  primary: ["#181817", "#f4f4f2"],
  "primary-fg": ["#ffffff", "#0f0f0e"],
};

/** One spelling per colour: lower case, no spaces. */
function normalised(colour: string): string {
  return colour.toLowerCase().replaceAll(/\s+/g, "");
}

function pixels(value: string): number {
  const match = /^(\d+(?:\.\d+)?)px$/.exec(value);
  if (match?.[1] === undefined) throw new Error(`${value} is not a px length.`);
  return Number(match[1]);
}

/** The tokens of a group whose name matches, each as [name, value]; sizes are the same in both themes. */
function tokensOf(group: "spacing" | "fontSize", prefix: RegExp): [string, string][] {
  return source[group].tokens
    .filter((token) => prefix.test(token.name))
    .map((token) => [token.name, resolveValue(source, token.name, "light")]);
}

describe("tokens.json against spec.md", () => {
  describe("Colours", () => {
    for (const theme of ["light", "dark"] as const) {
      it.each(Object.entries(SPEC_COLOURS))(`${theme}: --%s`, (alias, [light, dark]) => {
        expect(normalised(resolveValue(source, alias, theme))).toBe(
          normalised(theme === "light" ? light : dark),
        );
      });
    }
  });

  describe("Sizes", () => {
    const sizes = tokensOf("spacing", /^(control|row)-/);

    it("has control and row tokens to check", () => {
      expect(sizes.map(([name]) => name)).toEqual(
        expect.arrayContaining(["control-md", "control-lg", "row-default", "row-relaxed"]),
      );
    });

    it.each(sizes)("--%s (%s) is at least 44px", (_name, value) => {
      expect(pixels(value)).toBeGreaterThanOrEqual(44);
    });

    it.each(tokensOf("fontSize", /^text-/))(
      "the font-size step --%s (%s) is at least 14px",
      (_name, value) => {
        expect(pixels(value)).toBeGreaterThanOrEqual(14);
      },
    );

    it("has no two font-size steps of the same size", () => {
      const values = source.fontSize.tokens.map((token) => token.value);
      expect(new Set(values).size).toBe(values.length);
    });

    it.each(typeStyles(source).map((style) => [style.name, style.fontSize]))(
      "the type role %s (%s) is at least 14px",
      (_name, fontSize) => {
        expect(pixels(fontSize)).toBeGreaterThanOrEqual(14);
      },
    );

    it("sets --text-body at 16px", () => {
      const body = typeStyles(source).find((style) => style.name === "body");
      expect(body?.fontSize).toBe("16px");
      expect(resolveValue(source, "text-md", "light")).toBe("16px");
    });
  });

  describe("Corners", () => {
    it.each([
      ["radius-control", "12px"],
      ["radius-card", "14px"],
      ["radius-dialog", "20px"],
    ])("--%s is %s", (role, value) => {
      const step = radiusRoles[role];
      if (step === undefined) throw new Error(`theme-mapping.ts has no radius role ${role}.`);
      expect(resolveValue(source, step, "light")).toBe(value);
    });
  });
});
