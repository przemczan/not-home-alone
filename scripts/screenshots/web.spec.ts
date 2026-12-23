import { join } from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "../../e2e/support/test.ts";
import { makeDemoFamily, type DemoFamily } from "./demo-family.ts";

/**
 * The web app's screenshots, which the README shows, taken as Anna of the demo family
 * (demo-family.ts) on a desktop browser. Run with `pnpm screenshots:web` (playwright.config.ts here).
 */

const SCREENSHOTS = join(import.meta.dirname, "..", "..", "docs", "screenshots", "web");

interface Screen {
  /** The file's name in docs/screenshots/web/, without `.png`. */
  readonly name: string;
  readonly path: (family: DemoFamily) => string;
  /** Brings the opened page to what the screenshot shows, and waits for its data. */
  readonly ready: (page: Page) => Promise<void>;
}

const screens: readonly Screen[] = [
  {
    name: "today",
    path: () => "/",
    ready: async (page) => {
      await expect(page.getByText("Hello, Anna.", { exact: false })).toBeVisible();
      await expect(page.getByText("Swimming lesson").first()).toBeVisible();
    },
  },
  {
    name: "shopping-list",
    path: (family) => `/shopping-list/${family.weeklyShopId}`,
    ready: async (page) => {
      await expect(page.getByRole("heading", { level: 1, name: "Weekly shop" })).toBeVisible();
      await expect(page.getByText("Batteries").first()).toBeVisible();
    },
  },
  {
    name: "calendar",
    path: () => "/calendar",
    ready: async (page) => {
      await expect(page.getByText("Swimming lesson").first()).toBeVisible();
    },
  },
  {
    name: "tasks",
    path: () => "/tasks",
    ready: async (page) => {
      const all = page
        .getByRole("tablist", { name: "Which tasks" })
        .getByRole("tab", { name: "All" });
      await all.click();
      // The click leaves the tab focused, and its focus ring isn't for the screenshot.
      await all.blur();
      await expect(page.getByText("Take out the rubbish").first()).toBeVisible();
    },
  },
  {
    name: "chat",
    path: (family) => `/chat/${family.generalId}`,
    ready: async (page) => {
      await expect(page.getByText("Yes, if your room is tidy by then")).toBeVisible();
    },
  },
];

test("the web app's screenshots", async ({ browser }) => {
  const family = await makeDemoFamily(browser);
  const page = family.anna.page;
  // So no tab's underline is caught on its way.
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const screen of screens) {
    await test.step(screen.name, async () => {
      await page.goto(screen.path(family));
      await screen.ready(page);
      await page.screenshot({
        path: join(SCREENSHOTS, `${screen.name}.png`),
        animations: "disabled",
        caret: "hide",
      });
    });
  }
});
