import { defineProject } from "vitest/config";

export default defineProject({
  test: { name: "update-helper", setupFiles: ["./src/test-support/skip-disk-sync.ts"] },
});
