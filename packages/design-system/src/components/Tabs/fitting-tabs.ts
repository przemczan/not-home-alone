/** The space between two tabs, and between the last tab and More, in px: the strip's `gap-5`. */
const TAB_GAP = 20;

/** The first tab stays in the bar while this much is left for a More button naming the current tab, in px. */
const SMALLEST_NAMED_BUTTON = 96;

/** The widths of a tab bar and of all it could hold, in px. */
export interface TabBarWidths {
  readonly bar: number;
  /** Each tab in its selected weight, so how many fit doesn't depend on which is selected. */
  readonly tabs: readonly number[];
  /** The More button saying "More". */
  readonly more: number;
  /** The More button naming each tab, in the tabs' order. */
  readonly namedMore: readonly number[];
}

/**
 * How many tabs the bar shows, counted from the first; the rest are in More
 * (docs/design-system/decisions/0019-tabs-that-do-not-fit.md). `currentIndex` is -1 when no tab is
 * current. A bar that isn't laid out has no width, and shows every tab.
 */
export function fittingTabs(widths: TabBarWidths, currentIndex: number): number {
  const { bar, tabs, more, namedMore } = widths;
  const all = tabs.reduce((sum, width) => sum + width, 0) + TAB_GAP * (tabs.length - 1);
  if (bar <= 0 || all <= bar) return tabs.length;

  const besideMore = tabsBeside(more, widths);
  if (currentIndex < besideMore) return besideMore;

  // The current tab stays inside More, even when its short name would free a place for it.
  const besideNamed = Math.min(tabsBeside(namedMore[currentIndex] ?? more, widths), currentIndex);
  const firstTabStays = (tabs[0] ?? 0) + TAB_GAP + SMALLEST_NAMED_BUTTON <= bar;
  return besideNamed === 0 && currentIndex > 0 && firstTabStays ? 1 : besideNamed;
}

/** How many tabs fit beside a button of the width. */
function tabsBeside(button: number, { bar, tabs }: TabBarWidths): number {
  let used = button;
  let count = 0;
  for (const width of tabs) {
    used += width + TAB_GAP;
    if (used > bar) break;
    count += 1;
  }
  return count;
}
