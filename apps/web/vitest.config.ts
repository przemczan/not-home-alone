import { defaultServerConditions } from "vite";
import { configDefaults, defineProject } from "vitest/config";

// Workspace packages are tested from their sources, not their built JavaScript.
export const conditions = ["@nothomealone/source", ...defaultServerConditions];

/** The test files that need a worker of their own: vitest.isolated.config.ts runs them. */
export const isolatedTestFiles = [
  // They mock a module, which modules loaded before them would already hold.
  "src/app-sign-in.test.tsx",
  "src/location-locate.test.tsx",
  "src/location-map.test.tsx",
  "src/location-places.test.tsx",
  "src/passkeys.test.tsx",
  "src/surfaces/location/use-locate-now.test.ts",
  // They add to the page a browser API that jsdom lacks.
  "src/profile.test.tsx",
  "src/web-push.test.tsx",
  // It loads its module again for each test.
  "src/shell/service-worker.test.ts",
  // It leaves drafts in the conversations, which the app keeps until signing out.
  "src/chat.test.tsx",
];

export default defineProject({
  resolve: { conditions },
  ssr: { resolve: { conditions } },
  test: {
    name: "web",
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    // The test files a worker runs share one page and the modules they import, so the app is loaded
    // once per worker, not once per file. A file must leave no module or global changed.
    isolate: false,
    // pwa/vitest.config.ts runs those in Node.
    exclude: [...configDefaults.exclude, "pwa/**", ...isolatedTestFiles],
  },
});
