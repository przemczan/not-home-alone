import { fileURLToPath } from "node:url";
import { defineConfig } from "oxlint";

const inRepository = (file: string): string => fileURLToPath(new URL(file, import.meta.url));

export default defineConfig({
  // react is on everywhere: oxlint applies the categories to a plugin an override turns on after
  // that override's rules, so a react rule could not be turned off there.
  plugins: [
    "eslint",
    "typescript",
    "unicorn",
    "oxc",
    "import",
    "node",
    "promise",
    "vitest",
    "react",
  ],
  categories: { correctness: "error", suspicious: "error" },
  options: { typeAware: true, denyWarnings: true, reportUnusedDisableDirectives: "error" },
  ignorePatterns: ["**/dist/**", "playwright-report/**", "test-results/**"],
  // The boundary rules of docs/architecture/decisions/0004-module-layers.md; see tools/lint-rules/.
  jsPlugins: [inRepository("./tools/lint-rules/src/plugin.ts")],
  rules: {
    "nothomealone/module-boundaries": "error",
    "nothomealone/workspace-boundaries": "error",
    "nothomealone/web-layers": "error",
    "typescript/no-floating-promises": "error",
    "typescript/no-misused-promises": "error",
    "import/no-cycle": "error",
    // Vitest's expect takes an optional message as its second argument.
    "vitest/valid-expect": ["error", { maxArgs: 2 }],
    // A test's own assertion helpers are named expect…, such as expectProblem.
    "vitest/expect-expect": ["error", { assertFunctionNames: ["expect", "expect*"] }],
    // JSX compiles with the automatic runtime, which needs no React in scope.
    "react/react-in-jsx-scope": "off",
  },
});
