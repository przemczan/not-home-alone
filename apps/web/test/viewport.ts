import { vi } from "vitest";

/**
 * Lays the tests out at desktop width: every `min-width` media query matches, so the shell shows
 * the side bar. `vi.unstubAllGlobals()` goes back to the phone width of vitest.setup.ts.
 */
export function atDesktopWidth(): void {
  vi.stubGlobal("matchMedia", (query: string): MediaQueryList =>
    Object.assign(new EventTarget(), {
      matches: query.includes("min-width"),
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
    }),
  );
}
