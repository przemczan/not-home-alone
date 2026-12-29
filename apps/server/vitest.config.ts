import { defaultServerConditions } from "vite";
import { configDefaults, defineProject } from "vitest/config";

// Workspace packages are tested from their sources, not their built JavaScript. Dependencies resolve
// as Node resolves them: `module` is a bundler's condition, and what it names may not load in Node.
export const conditions = [
  "@nothomealone/source",
  ...defaultServerConditions.filter((condition) => condition !== "module"),
];

/** The test files that need a worker of their own: vitest.isolated.config.ts runs them. */
export const isolatedTestFiles = [
  // They spy on a faked global timer, which would be put back as the faked one.
  "src/platform/notifications/reminder-timer.test.ts",
  "src/platform/systemd-notify.test.ts",
  // It mocks `node:https`, which modules loaded before it would already hold.
  "src/platform/outgoing-requests/strangers-redirect.test.ts",
  // It measures the memory of its process.
  "src/platform/storage/uploads/uploads-routes.test.ts",
];

export default defineProject({
  resolve: { conditions },
  ssr: { resolve: { conditions } },
  test: {
    name: "server",
    // The test files a worker runs share the modules they import, so each is loaded once per worker,
    // not once per file. A file must leave no module or global changed for the next one.
    isolate: false,
    exclude: [...configDefaults.exclude, ...isolatedTestFiles],
  },
});
