import { expect, test } from "./support/test.ts";
import { watchCspViolations } from "./support/csp.ts";
import { signedInFamily } from "./support/family.ts";
import { ORIGIN } from "./support/instance.ts";
import { expectTouchFriendly } from "./support/layout.ts";
import { currentTab, familyHeader } from "./support/navigation.ts";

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

  await expect(
    page.getByRole("heading", { level: 1, name: "Nie znaleziono strony" }),
  ).toBeVisible();
  await expect(page.getByText("Nie ma takiej strony")).toBeVisible();
  await expectTouchFriendly(page);
  await page.getByRole("link", { name: "Przejdź do ekranu Dziś" }).click();
  await expect(page).toHaveURL(/\/$/);
});

/** Where the page's init scripts keep the theme they saw at first render, across reloads of the tab. */
const THEME_AT_FIRST_RENDER_KEY = "e2e-theme-at-first-render";

test("a phone gets the bottom bar, and no side bar", async ({ browser }) => {
  const [page] = await signedInFamily(browser, [{ role: "parent" }]);
  const cspViolations = await watchCspViolations(page);
  await page.setViewportSize({ width: 360, height: 800 });

  await page.goto("/");

  const nav = page.getByRole("navigation", { name: "Główne" });
  // Today and the first three modules, in navigation order; the other modules are under More.
  for (const name of ["Dziś", "Lista zakupów", "Kalendarz", "Czat"]) {
    await expect(nav.getByRole("link", { name })).toBeVisible();
  }
  await expect(nav.getByRole("link", { name: "Notatki" })).toHaveCount(0);
  await expect(nav.getByRole("button", { name: "Więcej" })).toBeVisible();
  await expect(nav).toHaveCount(1);
  await expect(nav.getByRole("link", { name: "Dziś" })).toHaveAttribute("aria-current", "page");
  // Members is in the More sheet on a phone, and in the side bar otherwise.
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

test("from desktop width the side bar holds every destination, Settings just above the avatar menu", async ({
  browser,
}) => {
  const [page] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  const cspViolations = await watchCspViolations(page);
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.goto("/");

  const nav = page.getByRole("navigation", { name: "Główne" });
  await expect(nav).toHaveCount(1);
  for (const name of [
    "Dziś",
    "Lista zakupów",
    "Kalendarz",
    "Czat",
    "Zadania",
    "Nagrody",
    "Notatki",
    "Dokumenty",
    "Osoby",
    "Ustawienia",
  ]) {
    await expect(nav.getByRole("link", { name })).toBeVisible();
  }
  const sideBar = await nav.boundingBox();
  expect(sideBar?.x, "the side bar's left").toBe(0);
  expect(sideBar?.height, "the side bar's height").toBeGreaterThan(400);

  const settings = nav.getByRole("link", { name: "Ustawienia" });
  const settingsBox = await settings.boundingBox();
  const accountBox = await page.getByRole("button", { name: /^Konto: / }).boundingBox();
  if (settingsBox === null || accountBox === null) throw new Error("The side bar's foot is hidden");
  const gap = accountBox.y - (settingsBox.y + settingsBox.height);
  expect(gap, "the gap between Settings and the avatar menu").toBeGreaterThanOrEqual(0);
  expect(gap, "the gap between Settings and the avatar menu").toBeLessThan(settingsBox.height);
  expect(accountBox.width, "the avatar menu's width, as Settings'").toBe(settingsBox.width);

  await settings.click();
  await expect(page.getByRole("heading", { name: "Ustawienia", level: 1 })).toBeVisible();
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

test("the Settings tab bar stays put, whatever the section's description", async ({ browser }) => {
  const [page] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);

  /** The tab bar's height and its bottom edge, from the viewport's top, on the section's page. */
  async function tabBarOn(path: string, section: string) {
    await page.goto(path);
    const sections = page.getByRole("navigation", { name: "Sekcje ustawień" });
    await expect(currentTab(sections)).toContainText(section);
    // The page header's tab strip, which holds the tabs.
    const box = await page.locator('[data-slot="page-header-tabs"]').boundingBox();
    if (box === null) throw new Error(`No tab bar on ${path}`);
    return { height: box.height, bottom: box.y + box.height };
  }

  for (const viewport of [
    { width: 360, height: 800 },
    { width: 1280, height: 800 },
  ]) {
    await test.step(`at ${viewport.width}px`, async () => {
      await page.setViewportSize(viewport);
      // Family and Sign-in have descriptions of different lengths.
      const family = await tabBarOn("/settings/family", "Rodzina");
      const signIn = await tabBarOn("/settings/sign-in", "Logowanie");
      expect(family.height, "the tab bar's height").toBe(48);
      expect(signIn, "the tab bar on Sign-in, as on Family").toEqual(family);
    });
  }
});

test("on a phone, a Settings section that doesn't fit the tab bar opens through More", async ({
  browser,
}) => {
  const [page] = await signedInFamily(browser, [{ role: "parent", isAdmin: true }]);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/settings/modules");
  const sections = page.getByRole("navigation", { name: "Sekcje ustawień" });

  await sections.getByRole("button", { name: "Więcej" }).click();
  await page.getByRole("menuitem", { name: "Kopie zapasowe" }).click();

  await expect(page).toHaveURL(`${ORIGIN}/settings/backups`);
  const more = sections.getByRole("button", { name: "Kopie zapasowe" });
  await expect(more).toBeFocused();
  await expect(currentTab(sections)).toHaveCount(1);
  await expectTouchFriendly(page);

  await more.click();
  await expect(page.getByRole("menuitem", { name: "Kopie zapasowe" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("from desktop width the side bar holds the bell and the avatar menu, and there is no top bar", async ({
  browser,
}) => {
  const [page] = await signedInFamily(browser, [{ role: "parent" }]);
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.goto("/");

  const sideBar = familyHeader(page);
  await expect(sideBar.getByRole("link", { name: /^Powiadomienia/ })).toBeVisible();
  await expect(sideBar.getByRole("button", { name: /^Konto: / })).toBeVisible();
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expectTouchFriendly(page);

  await page.setViewportSize({ width: 360, height: 800 });
  const appBar = page.getByRole("banner");
  await expect(appBar.getByRole("link", { name: /^Powiadomienia/ })).toBeVisible();
  await expect(appBar.getByRole("button", { name: /^Konto: / })).toBeVisible();
});
