import type { Page } from "@playwright/test";

/** Where the page's init scripts keep what they saw, across reloads of the tab. */
export const CSP_VIOLATIONS_KEY = "e2e-csp-violations";

/**
 * Watches every document the page loads for CSP violations, from its first script on: the console's
 * reports and the `securitypolicyviolation` events, which also catch a refusal the code caught.
 * Answers a function that reads them.
 */
export async function watchCspViolations(page: Page): Promise<() => Promise<unknown[]>> {
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && /Content.Security.Policy/i.test(message.text())) {
      consoleErrors.push(message.text());
    }
  });
  await page.addInitScript((key) => {
    document.addEventListener("securitypolicyviolation", (event) => {
      const seen: unknown = JSON.parse(sessionStorage.getItem(key) ?? "[]");
      const violation = `${event.violatedDirective} ${event.blockedURI} at ${event.sourceFile}:${String(event.lineNumber)}`;
      sessionStorage.setItem(
        key,
        JSON.stringify([...(Array.isArray(seen) ? seen : []), violation]),
      );
    });
  }, CSP_VIOLATIONS_KEY);
  return async () => {
    const seen: unknown = JSON.parse(
      await page.evaluate((key) => sessionStorage.getItem(key) ?? "[]", CSP_VIOLATIONS_KEY),
    );
    return [...consoleErrors, ...(Array.isArray(seen) ? seen : [seen])];
  };
}
