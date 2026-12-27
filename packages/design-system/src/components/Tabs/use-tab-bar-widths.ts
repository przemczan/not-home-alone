import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { TabBarWidths } from "./fitting-tabs.ts";

const widthOf = (element: Element) => element.getBoundingClientRect().width;

const flat = ({ bar, tabs, more, namedMore }: TabBarWidths) => [bar, more, ...tabs, ...namedMore];

function sameWidths(one: TabBarWidths, other: TabBarWidths): boolean {
  const others = flat(other);
  const ones = flat(one);
  return ones.length === others.length && ones.every((width, index) => width === others[index]);
}

/**
 * Measures the tab bar and the copies of all it could hold: each tab, then More, then More naming
 * each tab, as the children of `copiesRef`'s element, which is as wide as they are together. It
 * measures before paint, and again when the bar's width or a copy's changes: a label, a count, the
 * font or the text size. Undefined until the first measure.
 */
export function useTabBarWidths(tabCount: number) {
  const barRef = useRef<HTMLDivElement>(null);
  const copiesRef = useRef<HTMLDivElement>(null);
  const [widths, setWidths] = useState<TabBarWidths>();

  const measure = useCallback(() => {
    if (barRef.current === null || copiesRef.current === null) return;
    const copies = Array.from(copiesRef.current.children, widthOf);
    const next: TabBarWidths = {
      bar: widthOf(barRef.current),
      tabs: copies.slice(0, tabCount),
      more: copies[tabCount] ?? 0,
      namedMore: copies.slice(tabCount + 1),
    };
    setWidths((known) => (known !== undefined && sameWidths(known, next) ? known : next));
  }, [tabCount]);

  // After every render, as a label is any node and can't be compared.
  useLayoutEffect(measure);

  useEffect(() => {
    // At once, as React would otherwise render the new tabs a frame after the new width is painted.
    const observer = new ResizeObserver(() => {
      flushSync(measure);
    });
    if (barRef.current !== null) observer.observe(barRef.current);
    if (copiesRef.current !== null) observer.observe(copiesRef.current);
    return () => {
      observer.disconnect();
    };
  }, [measure]);

  return { barRef, copiesRef, widths };
}
