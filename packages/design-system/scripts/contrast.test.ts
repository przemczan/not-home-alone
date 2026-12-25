// @vitest-environment node
import { describe, expect, it } from "vitest";
import { loadTokenSource, resolveValue } from "./token-source.ts";

const source = loadTokenSource();

/** The sRGB channels of a #rgb or #rrggbb colour, 0–255; anything else fails the test clearly. */
function channels(name: string, value: string): [number, number, number] {
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(value);
  const long = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value);
  const hex = short === null ? long?.slice(1, 4) : short.slice(1, 4).map((digit) => digit + digit);
  if (hex === undefined)
    throw new Error(
      `The token "${name}" resolves to ${value}: the contrast test reads only opaque hex colours.`,
    );
  const [r, g, b] = hex.map((pair) => Number.parseInt(pair, 16));
  return [r ?? 0, g ?? 0, b ?? 0];
}

/** WCAG 2.x relative luminance. */
function luminance(name: string, value: string): number {
  const [r, g, b] = channels(name, value).map((channel) => {
    const c = channel / 255;
    return c <= 0.040_45 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrast(first: string, second: string, theme: "light" | "dark"): number {
  const a = luminance(first, resolveValue(source, first, theme));
  const b = luminance(second, resolveValue(source, second, theme));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const pairs = [
  { foreground: "nha-brand-foreground", background: "nha-brand", minimum: 4.5 },
  { foreground: "nha-brand-foreground", background: "nha-brand-hover", minimum: 4.5 },
  { foreground: "nha-destructive-foreground", background: "nha-destructive", minimum: 4.5 },
  { foreground: "nha-primary-foreground", background: "nha-primary", minimum: 4.5 },
  { foreground: "nha-foreground", background: "nha-popover", minimum: 4.5 },
  { foreground: "nha-muted-foreground", background: "nha-popover", minimum: 4.5 },
  { foreground: "nha-muted-foreground", background: "nha-accent", minimum: 4.5 },
  { foreground: "nha-input", background: "nha-card", minimum: 3 },
  // The focus ring (WCAG 1.4.11 and 2.4.13): a solid outline on the page and on cards (decision 0015).
  { foreground: "nha-ring", background: "nha-background", minimum: 3 },
  { foreground: "nha-ring", background: "nha-card", minimum: 3 },
  // The logo's Ember (WCAG 1.4.11, graphics): the mark on its own square (muted), and "not" on the page, the side bar and the app bar (card).
  { foreground: "nha-indicator", background: "nha-background", minimum: 3 },
  { foreground: "nha-indicator", background: "nha-sidebar", minimum: 3 },
  { foreground: "nha-indicator", background: "nha-muted", minimum: 3 },
  { foreground: "nha-indicator", background: "nha-card", minimum: 3 },
  // The phone's fields, chips and tiles, on the page and on the dock.
  { foreground: "nha-foreground", background: "nha-fill", minimum: 4.5 },
  { foreground: "nha-subtle-foreground", background: "nha-fill", minimum: 4.5 },
  { foreground: "nha-muted-foreground", background: "nha-fill-dock", minimum: 4.5 },
] as const;

/** The member colours (docs/design-system/decisions/0007): their text on their tint, their strong tone on the card. */
const MEMBER_COLOURS = ["red", "orange", "yellow", "green", "teal", "blue", "violet", "pink"];

const memberPairs = MEMBER_COLOURS.flatMap((colour) => [
  {
    foreground: `nha-member-${colour}-foreground`,
    background: `nha-member-${colour}-subtle`,
    minimum: 4.5,
  },
  { foreground: `nha-member-${colour}`, background: "nha-card", minimum: 3 },
]);

describe("token contrast (WCAG)", () => {
  for (const theme of ["light", "dark"] as const) {
    it.each([...pairs, ...memberPairs])(
      `${theme}: $foreground on $background is at least $minimum:1`,
      ({ foreground, background, minimum }) => {
        expect(contrast(foreground, background, theme)).toBeGreaterThanOrEqual(minimum);
      },
    );
  }

  it("computes the reference ratios", () => {
    expect(luminance("white", "#fff")).toBeCloseTo(1);
    expect(luminance("black", "#000000")).toBe(0);
    expect(() => luminance("oklch", "oklch(0.5 0.1 30)")).toThrow(/only opaque hex/);
  });
});
