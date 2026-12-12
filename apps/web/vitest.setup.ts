// oxlint-disable-next-line import/no-unassigned-import -- adds the DOM matchers to expect.
import "@testing-library/jest-dom/vitest";
// oxlint-disable-next-line import/no-unassigned-import -- the Popover API and <dialog> jsdom lacks.
import "@nothomealone/design-system/testing/browser-stubs";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// jsdom has no matchMedia; a stand-in that matches nothing.
Object.defineProperty(window, "matchMedia", {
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

// Nor does it scroll; the router scrolls to the top on every navigation.
Object.defineProperty(window, "scrollTo", { writable: true, value: () => undefined });

afterEach(() => {
  cleanup();
});
