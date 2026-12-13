import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { ORIGIN, PORT } from "./e2e/support/instance.ts";

// Workers load this file again and inherit the environment, so they all name the one data folder
// the main process made; e2e/global-teardown.ts removes it.
process.env["E2E_DATA_DIR"] ??= mkdtempSync(join(tmpdir(), "nothomealone-e2e-"));

/** The smallest phone the app is laid out for (docs/design-system/spec.md › Layout), in Chrome. */
const phone = {
  ...devices["Desktop Chrome"],
  viewport: { width: 360, height: 780 },
  hasTouch: true,
  isMobile: true,
};

export default defineConfig({
  testDir: "e2e",
  forbidOnly: process.env["CI"] !== undefined,
  retries: process.env["CI"] === undefined ? 0 : 1,
  // Each worker runs its own Chromium, whose many processes and threads count against a container's
  // process limit: with more workers, the 1024 a run environment allows runs out and Chromium can't
  // start a page. Two workers run the suite as fast as more do.
  workers: 2,
  reporter: process.env["CI"] === undefined ? "list" : [["list"], ["html", { open: "never" }]],
  globalTeardown: "./e2e/global-teardown.ts",
  use: {
    baseURL: ORIGIN,
    trace: "retain-on-failure",
  },
  // The built server, as a release runs it: `pnpm build` comes first.
  webServer: {
    command: "node apps/server/dist/main.js",
    url: `http://127.0.0.1:${String(PORT)}/api/v1/health`,
    reuseExistingServer: false,
    stdout: "pipe",
    env: {
      DATA_DIR: process.env["E2E_DATA_DIR"],
      LISTEN_HOST: "127.0.0.1",
      LISTEN_PORT: String(PORT),
      PUBLIC_ORIGIN: ORIGIN,
      DEFAULT_LANGUAGE: "pl",
      LOG_LEVEL: "warn",
    },
  },
  projects: [
    // Makes the instance's one admin, whom every later test's family starts from, so it runs
    // once, on a phone.
    {
      name: "journey",
      testMatch: "accounts-journey.spec.ts",
      use: phone,
    },
    {
      name: "phone",
      // App install is checked once, in desktop Chromium: the phone project is the same browser.
      testIgnore: [
        "accounts-journey.spec.ts",
        "shopping-list-switch.spec.ts",
        "audit-log.spec.ts",
        "family-settings.spec.ts",
        "app-install.spec.ts",
      ],
      dependencies: ["journey"],
      use: phone,
    },
    {
      name: "desktop",
      testIgnore: [
        "accounts-journey.spec.ts",
        "shopping-list-switch.spec.ts",
        "audit-log.spec.ts",
        "family-settings.spec.ts",
      ],
      dependencies: ["journey"],
      use: { ...devices["Desktop Chrome"] },
    },
    // Switches a module off for the whole instance, which every other test shares, so it runs
    // alone, once they are all done.
    {
      name: "switching",
      testMatch: "shopping-list-switch.spec.ts",
      dependencies: ["phone", "desktop"],
      use: { ...devices["Desktop Chrome"] },
    },
    // Switches a module off and on again to see it in the audit log, so it runs once the
    // switching project is done, alone as that one does.
    {
      name: "audit-log",
      testMatch: "audit-log.spec.ts",
      dependencies: ["switching"],
      use: { ...devices["Desktop Chrome"] },
    },
    // Renames the family, which every page's header and every set-up and join page shows, so it
    // runs once the phone and desktop projects are done, and gives the name back.
    {
      name: "family",
      testMatch: "family-settings.spec.ts",
      dependencies: ["switching"],
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
