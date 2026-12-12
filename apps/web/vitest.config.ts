import { defaultServerConditions } from "vite";
import { defineProject } from "vitest/config";

// Workspace packages are tested from their sources, not their built JavaScript.
const conditions = ["@nothomealone/source", ...defaultServerConditions];

export default defineProject({
  resolve: { conditions },
  ssr: { resolve: { conditions } },
  test: { name: "web", environment: "jsdom", setupFiles: ["./vitest.setup.ts"] },
});
