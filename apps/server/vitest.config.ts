import { defaultServerConditions } from "vite";
import { defineProject } from "vitest/config";

// Workspace packages are tested from their sources, not their built JavaScript. Dependencies resolve
// as Node resolves them: `module` is a bundler's condition, and what it names may not load in Node.
const conditions = [
  "@nothomealone/source",
  ...defaultServerConditions.filter((condition) => condition !== "module"),
];

export default defineProject({
  resolve: { conditions },
  ssr: { resolve: { conditions } },
  test: { name: "server" },
});
