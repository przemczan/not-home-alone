import { fileURLToPath } from "node:url";
import { defineConfig, type Oxlintrc } from "oxlint";
import designSystemAdherence from "@nothomealone/design-system/lint/adherence.oxlintrc.json" with { type: "json" };

const inRepository = (file: string): string => fileURLToPath(new URL(file, import.meta.url));

// The design system's adherence rules (packages/design-system/README.md, LINT). A JSON import widens
// its severities to string, so it is typed as the .oxlintrc.json it is; oxlint validates it on load.
// Its jsPlugins paths are relative to its own file, so they are resolved from there.
// oxlint-disable-next-line typescript/no-unsafe-type-assertion
const adherenceConfig = designSystemAdherence as Oxlintrc;
const {
  $schema: _schema,
  extends: _extends,
  jsPlugins: adherencePlugins,
  ...adherence
} = adherenceConfig;
const adherenceFile = import.meta
  .resolve("@nothomealone/design-system/lint/adherence.oxlintrc.json");
const fromAdherenceFile = (file: string): string => fileURLToPath(new URL(file, adherenceFile));
type AdherenceOverride = NonNullable<Oxlintrc["overrides"]>[number];
const adherenceOverrides: readonly AdherenceOverride[] = adherence.overrides ?? [];
const overridesFor = (file: string): AdherenceOverride[] =>
  adherenceOverrides.filter((override) => override.files.includes(file));
// The adherence config's fixtures stand in for an app's screens: apps/web/src gets their rules,
// then the tests' exemptions again, as an override here comes after the extended ones.
const screenRules = overridesFor("fixtures/*.tsx").reduce<NonNullable<AdherenceOverride["rules"]>>(
  (rules, override) => ({ ...rules, ...override.rules }),
  {},
);

export default defineConfig({
  extends: [
    {
      ...adherence,
      jsPlugins: (adherencePlugins ?? []).map((plugin) =>
        typeof plugin === "string"
          ? fromAdherenceFile(plugin)
          : { ...plugin, specifier: fromAdherenceFile(plugin.specifier) },
      ),
    },
  ],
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
  ignorePatterns: [
    "**/dist/**",
    "playwright-report/**",
    "test-results/**",
    // Breaks every design system rule on purpose; packages/design-system/lint/fixtures.test.ts lints it.
    "packages/design-system/lint/fixtures/**",
  ],
  // The boundary rules of docs/architecture/decisions/0004-module-layers.md; see tools/lint-rules/.
  jsPlugins: [inRepository("./tools/lint-rules/src/plugin.ts")],
  overrides: [
    { files: ["apps/web/src/**"], rules: screenRules },
    ...overridesFor("**/*.test.tsx"),
    {
      files: ["e2e/**/*.spec.ts"],
      rules: {
        "eslint/no-restricted-imports": [
          "error",
          {
            paths: [
              {
                name: "@playwright/test",
                importNames: ["test"],
                message:
                  "Import test from e2e/support/test.ts, which closes the browser contexts a test opens.",
              },
            ],
          },
        ],
      },
    },
  ],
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
