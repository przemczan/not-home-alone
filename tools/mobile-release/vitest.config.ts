import { defaultServerConditions } from "vite";
import { defineProject } from "vitest/config";

// The API-version check reads @nothomealone/contracts from its sources, as the release workflow runs it.
const conditions = ["@nothomealone/source", ...defaultServerConditions];

export default defineProject({
  resolve: { conditions },
  ssr: { resolve: { conditions } },
  test: { name: "mobile-release" },
});
