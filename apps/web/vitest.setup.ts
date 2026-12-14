// oxlint-disable-next-line import/no-unassigned-import -- adds the DOM matchers to expect.
import "@testing-library/jest-dom/vitest";
// oxlint-disable-next-line import/no-unassigned-import -- the Popover API and <dialog> jsdom lacks.
import "@nothomealone/design-system/testing/browser-stubs";
// oxlint-disable-next-line import/no-unassigned-import -- IndexedDB, which jsdom lacks, for the offline shopping list.
import "fake-indexeddb/auto";
import { onlineManager } from "@tanstack/react-query";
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

afterEach(async () => {
  cleanup();
  // A test that went offline leaves TanStack's one online manager offline for the next.
  onlineManager.setOnline(true);
  // The offline database outlives each test, as it does a page: each test starts with none.
  // Imported here, not above, so a test file's `vi.mock` of what it imports (the passkey
  // ceremony's library, through the session) is in place first.
  const { clearOfflineData } = await import("./src/api/offline/clear-offline-data.ts");
  await clearOfflineData();
});
