import { defineProject } from "vitest/config";

// Only the Node scripts are tests here; Gradle's build/ folders and the Kotlin sources hold none.
export default defineProject({
  test: { name: "mobile", include: ["scripts/**/*.test.ts"] },
});
