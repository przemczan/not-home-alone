import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

const PORT = 8471;

// Workers load this file again and inherit the environment, so they all name the one data folder
// the main process made; e2e/global-teardown.ts removes it.
process.env["E2E_DATA_DIR"] ??= mkdtempSync(join(tmpdir(), "nothomealone-e2e-"));

export default defineConfig({
  testDir: "e2e",
  forbidOnly: process.env["CI"] !== undefined,
  retries: process.env["CI"] === undefined ? 0 : 1,
  reporter: process.env["CI"] === undefined ? "list" : [["list"], ["html", { open: "never" }]],
  globalTeardown: "./e2e/global-teardown.ts",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
  },
  // The built server, as a release runs it: `pnpm build` comes first.
  webServer: {
    command: "node apps/server/dist/main.js",
    url: `http://127.0.0.1:${PORT}/api/v1/health`,
    reuseExistingServer: false,
    stdout: "pipe",
    env: {
      DATA_DIR: process.env["E2E_DATA_DIR"],
      LISTEN_HOST: "127.0.0.1",
      LISTEN_PORT: String(PORT),
      DEFAULT_LANGUAGE: "pl",
      LOG_LEVEL: "warn",
    },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
