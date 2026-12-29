import { defineProject } from "vitest/config";
import { conditions, isolatedTestFiles } from "./vitest.config.ts";

// The test files that can't share a worker with the others, each in one of its own.
export default defineProject({
  resolve: { conditions },
  ssr: { resolve: { conditions } },
  test: {
    name: "web-isolated",
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: isolatedTestFiles,
  },
});
