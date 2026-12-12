import { defaultServerConditions } from "vite";
import { defineProject } from "vitest/config";

// Workspace packages are tested from their sources, not their built JavaScript.
const conditions = ["@nothomealone/source", ...defaultServerConditions];

/**
 * pwa/ is build code and a worker, not a page: its tests run in Node, where the design system's
 * token and brand files are read from disk, not served as browser URLs.
 */
export default defineProject({
  resolve: { conditions },
  ssr: { resolve: { conditions } },
  test: { name: "web-pwa", environment: "node" },
});
