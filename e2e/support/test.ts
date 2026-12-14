import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";

/**
 * Playwright's own test, closing every browser context the test opened once it ends. A context made
 * with `browser.newContext()`, as every signed-in member's device is, otherwise stays open with its
 * pages until the worker's browser closes, and those pages' processes pile up through the run until
 * Chromium meets a run environment's process limit and can't start a page (see playwright.config.ts).
 */
export const test = base.extend<{ closeOpenedContexts: undefined }>({
  closeOpenedContexts: [
    async ({ browser }, use) => {
      const openBefore = new Set(browser.contexts());
      await use(undefined);
      const opened = browser.contexts().filter((context) => !openBefore.has(context));
      await Promise.all(opened.map((context) => context.close()));
    },
    { auto: true },
  ],
});
