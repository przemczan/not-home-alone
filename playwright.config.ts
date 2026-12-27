import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { ORIGIN, PORT } from "./e2e/support/instance.ts";
import { MOCK_AI_ADDRESS } from "./e2e/support/mock-ai-provider.ts";
import { MOCK_APPLE_ORIGIN } from "./e2e/support/mock-apple-provider.ts";
import { MOCK_GITHUB_ORIGIN, MOCK_GITHUB_REPOSITORY } from "./e2e/support/mock-github-release.ts";
import { MOCK_OIDC_ORIGIN } from "./e2e/support/mock-oidc-provider.ts";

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
  webServer: [
    // The built server, as a release runs it: `pnpm build` comes first.
    {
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
        // The release check asks the stub below rather than GitHub (e2e/updates-settings.spec.ts).
        UPDATE_CHECK_API_ORIGIN: MOCK_GITHUB_ORIGIN,
        UPDATE_CHECK_REPOSITORY: MOCK_GITHUB_REPOSITORY,
        // Sign in with Apple asks the stub below rather than Apple (e2e/sso-apple.spec.ts).
        APPLE_SIGN_IN_ORIGIN: MOCK_APPLE_ORIGIN,
      },
    },
    // A generic OpenID Connect provider on loopback, which e2e/sso.spec.ts adds and signs in with.
    {
      command: "node e2e/support/mock-oidc-provider.ts",
      url: `${MOCK_OIDC_ORIGIN}/.well-known/openid-configuration`,
      reuseExistingServer: false,
      stdout: "pipe",
    },
    // Sign in with Apple's endpoints on loopback, which e2e/sso-apple.spec.ts signs in with.
    {
      command: "node e2e/support/mock-apple-provider.ts",
      url: `${MOCK_APPLE_ORIGIN}/auth/keys`,
      reuseExistingServer: false,
      stdout: "pipe",
    },
    // GitHub's latest-release API, with one release, which the server's release check asks.
    {
      command: "node e2e/support/mock-github-release.ts",
      url: `${MOCK_GITHUB_ORIGIN}/repos/${MOCK_GITHUB_REPOSITORY}/releases/latest`,
      reuseExistingServer: false,
      stdout: "pipe",
    },
    // An OpenAI-compatible model at home, which e2e/ai-provider.spec.ts connects.
    {
      command: "node e2e/support/mock-ai-provider.ts",
      url: `${MOCK_AI_ADDRESS}/models`,
      reuseExistingServer: false,
      stdout: "pipe",
    },
  ],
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
      // Check now is limited to once a minute per instance, so Settings › Updates runs once too.
      testIgnore: [
        "accounts-journey.spec.ts",
        "ai-provider.spec.ts",
        "shopping-list-switch.spec.ts",
        "chat-links.spec.ts",
        "send-to-chat.spec.ts",
        "audit-log.spec.ts",
        "family-settings.spec.ts",
        "sso.spec.ts",
        "sso-apple.spec.ts",
        "app-install.spec.ts",
        "updates-settings.spec.ts",
      ],
      dependencies: ["journey"],
      use: phone,
    },
    {
      name: "desktop",
      testIgnore: [
        "accounts-journey.spec.ts",
        "ai-provider.spec.ts",
        "shopping-list-switch.spec.ts",
        "chat-links.spec.ts",
        "send-to-chat.spec.ts",
        "audit-log.spec.ts",
        "family-settings.spec.ts",
        "sso.spec.ts",
        "sso-apple.spec.ts",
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
    // Switches notes off to see a chat link to a note say so, so it runs once the switching
    // project is done, alone as that one does.
    {
      name: "chat-links",
      testMatch: "chat-links.spec.ts",
      dependencies: ["switching"],
      use: { ...devices["Desktop Chrome"] },
    },
    // Switches chat off to see Send to chat leave an item's menu, so it runs once the chat-links
    // project is done, alone as that one does.
    {
      name: "send-to-chat",
      testMatch: "send-to-chat.spec.ts",
      dependencies: ["chat-links"],
      use: { ...devices["Desktop Chrome"] },
    },
    // Switches a module off and on again to see it in the audit log, so it runs once the
    // projects switching modules before it are done, alone as they do.
    {
      name: "audit-log",
      testMatch: "audit-log.spec.ts",
      dependencies: ["send-to-chat"],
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
    // Connects the family's one AI provider, which puts "Just say it" on everyone's Today, so it
    // runs once the projects that switch modules are done, and removes what it connected.
    {
      name: "ai-provider",
      testMatch: "ai-provider.spec.ts",
      dependencies: ["audit-log", "family"],
      use: { ...devices["Desktop Chrome"] },
    },
    // Adds an SSO provider, whose button the sign-in, join and confirm pages then show to every
    // test, so it runs alone, last of all, and disables what it added.
    {
      name: "sso",
      testMatch: "sso.spec.ts",
      dependencies: ["audit-log", "family"],
      use: { ...devices["Desktop Chrome"] },
    },
    // Adds an Apple provider, whose button the sign-in pages then show, and the family may have
    // only one: it runs alone, after the sso project, and removes what it added.
    {
      name: "sso-apple",
      testMatch: "sso-apple.spec.ts",
      dependencies: ["sso"],
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
