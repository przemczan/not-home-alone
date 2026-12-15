/**
 * Stand-ins for the browser APIs jsdom lacks and the components use. Exported as
 * `@nothomealone/design-system/testing/browser-stubs` for the apps' tests.
 */
import { MotionGlobalConfig } from "motion/react";

/**
 * jsdom has no `matchMedia()`: the components read breakpoints and reduced motion with it, and
 * Vaul reads `(display-mode: standalone)` as a sheet opens. This one matches nothing (a phone, no
 * preference); a test that needs a match stubs it with `vi.stubGlobal`.
 */
if (typeof window !== "undefined" && typeof window.matchMedia !== "function") {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string): MediaQueryList =>
      Object.assign(new EventTarget(), {
        matches: false,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
      }),
  });
}

/**
 * jsdom does no layout, and has no `getClientRects()`/`getBoundingClientRect()` on a Range nor
 * `document.elementFromPoint()`. ProseMirror (MarkdownEditor) calls them to scroll the selection
 * into view and to map a point to a position. These stubs answer as for an empty layout: no rects,
 * a zero rect, and no element at any point.
 */
if (typeof Range !== "undefined" && typeof Range.prototype.getClientRects !== "function") {
  Object.defineProperties(Range.prototype, {
    getClientRects: {
      configurable: true,
      value(): DOMRectList {
        // An empty, read-only list, as the browser returns for a collapsed range off screen.
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        return Object.assign([], { item: () => null }) as unknown as DOMRectList;
      },
    },
    getBoundingClientRect: { configurable: true, value: () => new DOMRect(0, 0, 0, 0) },
  });
}
if (typeof document !== "undefined" && typeof document.elementFromPoint !== "function") {
  Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => null });
}

/**
 * jsdom has no `ResizeObserver`, which Radix (Popper, Tabs, Switch, Checkbox) and Vaul create on
 * mount. This one never reports a size, as for an element that is never laid out.
 */
if (typeof window !== "undefined" && typeof window.ResizeObserver !== "function") {
  class ResizeObserverStub implements ResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  Object.defineProperty(window, "ResizeObserver", {
    configurable: true,
    writable: true,
    value: ResizeObserverStub,
  });
}

/**
 * jsdom has no pointer capture and no `scrollIntoView()`: Radix's Select-like listboxes and Vaul's
 * drag call them on pointer down, and Radix's menus scroll the highlighted item into view.
 */
if (typeof Element !== "undefined" && typeof Element.prototype.hasPointerCapture !== "function") {
  Object.defineProperties(Element.prototype, {
    hasPointerCapture: { configurable: true, value: () => false },
    setPointerCapture: { configurable: true, value: () => undefined },
    releasePointerCapture: { configurable: true, value: () => undefined },
  });
}
if (typeof Element !== "undefined" && typeof Element.prototype.scrollIntoView !== "function") {
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    writable: true,
    value: () => undefined,
  });
}

// jsdom runs no animation frames to completion: Motion's enter and exit would leave a closed
// overlay mounted until its spring settles. Skipping animations makes every change instant, as
// under reduced motion.
MotionGlobalConfig.skipAnimations = true;
