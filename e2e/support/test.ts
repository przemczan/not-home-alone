import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";

/**
 * Playwright's `test`, which closes every browser context a test opened once it ends. Playwright
 * closes the contexts a test makes itself with `browser.newContext()` (each device of
 * e2e/support/family.ts) only when the worker's browser closes, so without this each test's pages
 * pile up in the worker and their Chromium processes and threads run out the container's process
 * limit, crashing later tests' pages.
 */
export const test = base.extend<{ closesContextsAfterTest: undefined }>({
  closesContextsAfterTest: [
    async ({ browser }, use) => {
      await use(undefined);
      await Promise.all(browser.contexts().map((context) => context.close()));
    },
    { auto: true },
  ],
});
