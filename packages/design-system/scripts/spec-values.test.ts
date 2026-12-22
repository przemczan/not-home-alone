// @vitest-environment node
import { describe, expect, it } from "vitest";
import { loadTokenSource, resolveValue, typeStyles } from "./token-source.ts";

/**
 * The values docs/design-system/spec.md sets, so an edit to tokens.json can't drift from it:
 * Colours, Sizes and Tokens.
 */
const source = loadTokenSource();

/** spec.md › Colours, token by token, as [light, dark]. */
const SPEC_COLOURS: Readonly<Record<string, readonly [string, string]>> = {
  "nha-background": ["#f4f4f2", "#0f0f0e"],
  "nha-foreground": ["#0f0f0e", "#f4f4f2"],
  "nha-card": ["#ffffff", "#181817"],
  "nha-popover": ["#ffffff", "#181817"],
  "nha-primary": ["#181817", "#f4f4f2"],
  "nha-primary-foreground": ["#ffffff", "#0f0f0e"],
  "nha-secondary": ["#e9e9e6", "#262624"],
  "nha-muted": ["#f4f4f2", "#0a0a09"],
  "nha-muted-foreground": ["#50504c", "#b1b1ab"],
  "nha-subtle-foreground": ["#6b6b66", "#8a8a84"],
  "nha-accent": ["#f4f4f2", "#262624"],
  "nha-accent-pressed": ["#e9e9e6", "#3a3a37"],
  "nha-destructive": ["#c8102e", "#c8102e"],
  "nha-destructive-text": ["#8e0b20", "#ff8a97"],
  "nha-border": ["#dededa", "#262624"],
  "nha-border-strong": ["#d1d1cc", "#3a3a37"],
  "nha-input": ["#8a8a84", "#6b6b66"],
  "nha-ring": ["#f23d0f", "#f23d0f"],
  "nha-brand": ["#cc2f07", "#cc2f07"],
  "nha-brand-foreground": ["#ffffff", "#ffffff"],
  "nha-brand-subtle": ["#fff2ed", "rgba(242, 61, 15, 0.16)"],
  "nha-brand-subtle-foreground": ["#9e2406", "#ff9370"],
  "nha-indicator": ["#f23d0f", "#f23d0f"],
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
function tokensOf(
  group: "spacing" | "fontSize" | "radius" | "duration",
  prefix: RegExp,
): [string, string][] {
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
    const sizes = tokensOf("spacing", /^nha-(control|row)-/);

    it("has control and row tokens to check", () => {
      expect(sizes.map(([name]) => name)).toEqual(
        expect.arrayContaining([
          "nha-control-md",
          "nha-control-lg",
          "nha-row-default",
          "nha-row-relaxed",
        ]),
      );
    });

    it.each(sizes)("--%s (%s) is at least 44px", (_name, value) => {
      expect(pixels(value)).toBeGreaterThanOrEqual(44);
    });

    it.each(tokensOf("fontSize", /^nha-text-/))(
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

    it("sets the body type role at 16px", () => {
      const body = typeStyles(source).find((style) => style.name === "body");
      expect(body?.fontSize).toBe("16px");
      expect(resolveValue(source, "nha-text-md", "light")).toBe("16px");
    });
  });

  it.each([
    ["nha-field-xs", "112px"],
    ["nha-field-sm", "144px"],
    ["nha-field-md", "176px"],
    ["nha-field-lg", "272px"],
    ["nha-form-max", "560px"],
    ["nha-aside-width", "328px"],
    ["nha-content-narrow", "720px"],
    ["nha-content-max", "1440px"],
  ])("Sizes: --%s is %s", (name, value) => {
    expect(resolveValue(source, name, "light")).toBe(value);
  });

  // docs/mobile-app/ui-guidelines.md, section 8.
  it.each([
    ["nha-fill", "#f4f4f2", "#1c1c1a"],
    ["nha-fill-dock", "#f4f4f2", "#2b2b28"],
    ["nha-stage", "#000000", "#000000"],
    ["nha-dock-radius", "32px", "32px"],
    ["nha-dock-tab-height", "54px", "54px"],
    ["nha-text-panel", "22px", "22px"],
  ])("Phone: --%s is %s in light and %s in dark", (name, light, dark) => {
    expect(normalised(resolveValue(source, name, "light"))).toBe(light);
    expect(normalised(resolveValue(source, name, "dark"))).toBe(dark);
  });

  describe("Tokens › Corners", () => {
    it("has one radius scale: 6, 8, 12, 16, 20 and full", () => {
      expect(tokensOf("radius", /^nha-radius-/)).toEqual([
        ["nha-radius-xs", "6px"],
        ["nha-radius-sm", "8px"],
        ["nha-radius-md", "12px"],
        ["nha-radius-lg", "16px"],
        ["nha-radius-xl", "20px"],
        ["nha-radius-full", "999px"],
      ]);
    });
  });

  describe("Tokens › Motion", () => {
    it("has the durations instant 80, fast 120, base 200, slow 280 and exit 150ms", () => {
      expect(tokensOf("duration", /^nha-duration-/)).toEqual([
        ["nha-duration-instant", "80ms"],
        ["nha-duration-fast", "120ms"],
        ["nha-duration-base", "200ms"],
        ["nha-duration-slow", "280ms"],
        ["nha-duration-exit", "150ms"],
      ]);
    });

    it("presses to 0.97", () => {
      expect(resolveValue(source, "nha-press-scale", "light")).toBe("0.97");
    });
  });
});
