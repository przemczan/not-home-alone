import { describe, expect, it } from "vitest";
import { fittingTabs, type TabBarWidths } from "./fitting-tabs.ts";

/** Four tabs, 460px with their gaps. */
const widths = (bar: number, change: Partial<TabBarWidths> = {}): TabBarWidths => ({
  bar,
  tabs: [100, 100, 100, 100],
  more: 60,
  namedMore: [120, 120, 120, 120],
  ...change,
});

describe("fittingTabs", () => {
  it.each([
    { name: "shows all that fit exactly", given: widths(460), current: 0, shown: 4 },
    { name: "leaves room for More once one doesn't fit", given: widths(459), current: 0, shown: 3 },
    { name: "leaves room for the current tab's name", given: widths(459), current: 3, shown: 2 },
    {
      name: "leaves room for More when no tab is current",
      given: widths(300),
      current: -1,
      shown: 2,
    },
    {
      name: "keeps the current tab inside More when its short name frees a place",
      given: widths(299, { namedMore: [40, 40, 40, 40] }),
      current: 1,
      shown: 1,
    },
    { name: "cuts the name before the first tab goes", given: widths(216), current: 2, shown: 1 },
    { name: "leaves More alone at the narrowest", given: widths(215), current: 2, shown: 0 },
    { name: "shows all in a bar that isn't laid out", given: widths(0), current: 0, shown: 4 },
  ])("$name", ({ given, current, shown }) => {
    expect(fittingTabs(given, current)).toBe(shown);
  });
});
