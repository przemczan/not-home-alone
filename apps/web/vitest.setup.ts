// oxlint-disable-next-line import/no-unassigned-import -- adds the DOM matchers to expect.
import "@testing-library/jest-dom/vitest";
// oxlint-disable-next-line import/no-unassigned-import -- the browser APIs jsdom lacks (matchMedia, ResizeObserver…).
import "@nothomealone/design-system/testing/browser-stubs";
// oxlint-disable-next-line import/no-unassigned-import -- IndexedDB, which jsdom lacks, for the offline shopping list.
import "fake-indexeddb/auto";
import { onlineManager } from "@tanstack/react-query";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";
import { fallbackLanguage, i18n } from "./src/shell/i18n.ts";

// Each test renders the whole app in jsdom. In the workspace's full `pnpm test`, where every
// project's workers share the machine, a render that takes ~100 ms alone can pass the default
// 1 s `findBy…`/`waitFor` budget. Waiting up to 4 s, still within Vitest's 5 s per test, keeps
// a missing element a failure with its DOM dump, not a test timeout.
configure({ asyncUtilTimeout: 4000 });

// The files a worker runs share one page and one app: each starts with nothing stored, at the app's
// root, in the language the app starts in.
window.localStorage.clear();
window.sessionStorage.clear();
window.history.replaceState(null, "", "/");
delete document.documentElement.dataset["theme"];
await i18n.changeLanguage(fallbackLanguage);

// jsdom doesn't scroll; the router scrolls to the top on every navigation.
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
