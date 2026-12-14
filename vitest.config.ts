import { defaultServerConditions } from "vite";
import { defineConfig } from "vitest/config";

// The release scripts read workspace packages from their sources, as `pnpm release:assemble` does.
const conditions = ["@nothomealone/source", ...defaultServerConditions];

export default defineConfig({
  test: {
    projects: [
      "apps/*",
      "apps/web/pwa",
      "packages/*",
      "tools/*",
      {
        resolve: { conditions },
        ssr: { resolve: { conditions } },
        test: { name: "scripts", include: ["scripts/**/*.test.ts"] },
      },
    ],
    passWithNoTests: true,
  },
});
