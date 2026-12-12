import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      "apps/*",
      "apps/web/pwa",
      "packages/*",
      "tools/*",
      { test: { name: "scripts", include: ["scripts/**/*.test.ts"] } },
    ],
    passWithNoTests: true,
  },
});
