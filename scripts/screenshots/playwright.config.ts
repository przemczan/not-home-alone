import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { ORIGIN, PORT } from "../../e2e/support/instance.ts";
import { TIME_ZONE } from "./demo-family.ts";

/**
 * `pnpm screenshots:web`: the web app's screenshots in docs/screenshots/web/, of a fresh instance
 * filled with a demo family, after `pnpm build`. It runs the server on the end-to-end tests' port,
 * so not while they run.
 */

// As in playwright.config.ts: workers inherit the one data folder, which the teardown removes.
process.env["E2E_DATA_DIR"] ??= mkdtempSync(join(tmpdir(), "nothomealone-screenshots-"));

export default defineConfig({
  testDir: ".",
  testMatch: "web.spec.ts",
  workers: 1,
  reporter: "list",
  timeout: 180_000,
  globalTeardown: "../../e2e/global-teardown.ts",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: ORIGIN,
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
    colorScheme: "light",
    locale: "en-GB",
    timezoneId: TIME_ZONE,
  },
  webServer: {
    command: "node apps/server/dist/main.js",
    cwd: "../..",
    url: `http://127.0.0.1:${String(PORT)}/api/v1/health`,
    reuseExistingServer: false,
    stdout: "pipe",
    env: {
      DATA_DIR: process.env["E2E_DATA_DIR"],
      LISTEN_HOST: "127.0.0.1",
      LISTEN_PORT: String(PORT),
      PUBLIC_ORIGIN: ORIGIN,
      DEFAULT_LANGUAGE: "en",
      LOG_LEVEL: "warn",
      // Nothing asks GitHub for releases, so no update notice depends on when they are taken.
      UPDATE_CHECK: "false",
    },
  },
});
