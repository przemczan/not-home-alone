import type { Page } from "@playwright/test";
import { expect, test } from "./support/test.ts";
import { signedInFamily } from "./support/family.ts";
import { expectTouchFriendly } from "./support/layout.ts";

test("the shell loads in the instance's default language", async ({ page }) => {
  await page.goto("/");

  // Signed out, every page leads to sign-in.
  await expect(page.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "pl");
  await expectTouchFriendly(page);
});

test("a client path the server doesn't know falls back to the shell", async ({ browser }) => {
  const [page] = await signedInFamily(browser, [{ role: "child" }]);

  await page.goto("/no/such/page");

  await expect(page.getByRole("heading", { name: "Nie ma takiej strony" })).toBeVisible();
  await expectTouchFriendly(page);
  await page.getByRole("link", { name: "Przejdź na stronę główną" }).click();
  await expect(page).toHaveURL(/\/$/);
});

/** Where the page's init scripts keep what they saw, across reloads of the tab. */
const CSP_VIOLATIONS_KEY = "e2e-csp-violations";
const THEME_AT_FIRST_RENDER_KEY = "e2e-theme-at-first-render";

/**
 * Watches every document the page loads for CSP violations, from its first script on: the console's
 * reports and the `securitypolicyviolation` events, which also catch a refusal the code caught.
 * Answers a function that reads them.
 */
async function watchCspViolations(page: Page): Promise<() => Promise<unknown[]>> {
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

test("a phone gets the bottom bar, and no side bar", async ({ browser }) => {
  const [page] = await signedInFamily(browser, [{ role: "parent" }]);
  const cspViolations = await watchCspViolations(page);
  await page.setViewportSize({ width: 360, height: 800 });

  await page.goto("/");

  const nav = page.getByRole("navigation", { name: "Główne" });
  await expect(nav.getByRole("link", { name: "Lista zakupów" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Notatki" })).toBeVisible();
  await expect(nav).toHaveCount(1);
  await expect(nav.getByRole("link", { name: "Dziś" })).toHaveAttribute("aria-current", "page");
  // Members is in the avatar menu on a phone, and only in the side bar otherwise.
  await expect(nav.getByRole("link", { name: "Osoby" })).toHaveCount(0);
  const bar = await nav.boundingBox();
  expect(bar?.y, "the bar's top").toBeGreaterThan(700);
  expect((bar?.y ?? 0) + (bar?.height ?? 0), "the bar's bottom").toBe(800);

  await nav.getByRole("link", { name: "Lista zakupów" }).click();
  await expect(nav.getByRole("link", { name: "Lista zakupów" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(await cspViolations()).toEqual([]);
});

test("from desktop width the side bar holds every destination", async ({ browser }) => {
  const [page] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  const cspViolations = await watchCspViolations(page);
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.goto("/");

  const nav = page.getByRole("navigation", { name: "Główne" });
  await expect(nav).toHaveCount(1);
  for (const name of ["Dziś", "Lista zakupów", "Notatki", "Osoby", "Ustawienia"]) {
    await expect(nav.getByRole("link", { name })).toBeVisible();
  }
  const sideBar = await nav.boundingBox();
  expect(sideBar?.x, "the side bar's left").toBe(0);
  expect(sideBar?.height, "the side bar's height").toBeGreaterThan(400);
  expect(await cspViolations()).toEqual([]);
});

test("a theme choice is kept on the device, and shows before the app renders", async ({
  browser,
}) => {
  const [page] = await signedInFamily(browser, [{ role: "child" }]);
  const cspViolations = await watchCspViolations(page);
  // Each document notes the theme `<html>` has when the app first puts anything in #root.
  await page.addInitScript((key) => {
    sessionStorage.removeItem(key);
    new MutationObserver((_mutations, observer) => {
      const root = document.getElementById("root");
      if (root === null || root.childElementCount === 0) return;
      sessionStorage.setItem(key, document.documentElement.dataset["theme"] ?? "none");
      observer.disconnect();
    }).observe(document, { childList: true, subtree: true });
  }, THEME_AT_FIRST_RENDER_KEY);
  const themeAtFirstRender = () =>
    page.evaluate((key) => sessionStorage.getItem(key), THEME_AT_FIRST_RENDER_KEY);
  await page.emulateMedia({ colorScheme: "light" });

  await page.goto("/");
  await page.getByRole("button", { name: /^Konto: / }).click();
  await page.getByRole("menuitemradio", { name: "Ciemny" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.reload();
  await expect(page.getByRole("button", { name: /^Konto: / })).toBeVisible();
  expect(await themeAtFirstRender()).toBe("dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await test.step("Auto follows the system again", async () => {
    await page.getByRole("button", { name: /^Konto: / }).click();
    await page.getByRole("menuitemradio", { name: "Automatyczny" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(await page.evaluate(() => window.localStorage.getItem("nha-theme"))).toBeNull();
  });
  expect(await cspViolations()).toEqual([]);
});
