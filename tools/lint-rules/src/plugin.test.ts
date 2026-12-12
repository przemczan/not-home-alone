import path from "node:path";
import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import plugin from "./plugin.ts";

RuleTester.describe = describe;
RuleTester.it = it;

// The rules read the workspaces from this repository; the linted files need not exist.
const repositoryRoot = path.resolve(import.meta.dirname, "../../..");
const inRepository = (file: string): string => path.join(repositoryRoot, file);
const tester = new RuleTester({ languageOptions: { sourceType: "module" } });

const choresApplication = inRepository("apps/server/src/modules/chores/application/add-chore.ts");
const choresDomain = inRepository("apps/server/src/modules/chores/domain/chore.ts");
const choresHttpAdapter = inRepository("apps/server/src/modules/chores/adapters/http/routes.ts");

tester.run("module-boundaries", plugin.rules["module-boundaries"], {
  valid: [
    { filename: choresApplication, code: `import { Members } from "../../members/index.ts";` },
    { filename: choresApplication, code: `import { Chore } from "../domain/chore.ts";` },
    { filename: choresDomain, code: `import type { Member } from "../../members/index.ts";` },
    { filename: choresDomain, code: `export type { Member } from "../../members/index.ts";` },
    { filename: choresDomain, code: `let member: import("../../members/index.ts").Member;` },
    { filename: choresDomain, code: `import { isAdult } from "../../members/index.domain.ts";` },
    { filename: choresHttpAdapter, code: `import { routeTable } from "@nothomealone/contracts";` },
    {
      filename: inRepository("apps/server/src/platform/http/server.ts"),
      code: `import { routeTable } from "@nothomealone/contracts";`,
    },
  ],
  invalid: [
    ...[
      `import { isAdult } from "../../members/index.ts";`,
      `import { type Member } from "../../members/index.ts";`,
      `export { isAdult } from "../../members/index.ts";`,
      `const members = await import("../../members/index.ts");`,
    ].map((code) => ({
      filename: choresDomain,
      code,
      errors: [{ message: /only with `import type`/ }],
    })),
    ...[
      `import { Member } from "../../members/domain/member.ts";`,
      `import type { Member } from "../../members/domain/member.ts";`,
      `export { Member } from "../../members/domain/member.ts";`,
      `export * from "../../members/domain/member.ts";`,
      `const members = await import("../../members/domain/member.ts");`,
      `let member: import("../../members/domain/member.ts").Member;`,
    ].map((code) => ({ filename: choresApplication, code, errors: [{ message: /public entry/ }] })),
    {
      filename: choresApplication,
      code: `import { ChoreTable } from "../adapters/sqlite/chore-table.ts";`,
      errors: [{ message: /layers import only inward/ }],
    },
    {
      filename: choresApplication,
      code: `import { routeTable } from "@nothomealone/contracts";`,
      errors: [{ message: /only adapters map to and from the contracts/ }],
    },
    {
      filename: choresDomain,
      code: `import type { RouteDefinition } from "@nothomealone/contracts";`,
      errors: [{ message: /only adapters map to and from the contracts/ }],
    },
    {
      filename: inRepository("apps/server/src/platform/events/event-bus.ts"),
      code: `import { Chores } from "../../modules/chores/index.ts";`,
      errors: [{ message: /src\/platform\/ is below the modules and never imports one/ }],
    },
  ],
});

tester.run("workspace-boundaries", plugin.rules["workspace-boundaries"], {
  valid: [
    { filename: choresApplication, code: `import { routeTable } from "@nothomealone/contracts";` },
    { filename: choresApplication, code: `import { readFile } from "node:fs/promises";` },
    {
      filename: inRepository("oxlint.config.ts"),
      code: `import plugin from "./tools/lint-rules/src/plugin.ts";`,
    },
  ],
  invalid: [
    {
      filename: inRepository("packages/contracts/src/a.ts"),
      code: `import { start } from "@nothomealone/server/src/main.ts";`,
      errors: [{ message: /apps\/server is run, never imported/ }],
    },
    {
      filename: inRepository("apps/web/src/api/client.ts"),
      code: `import { start } from "../../../server/src/main.ts";`,
      errors: [{ message: /apps\/server is run, never imported/ }],
    },
    {
      filename: inRepository("packages/contracts/src/a.ts"),
      code: `import plugin from "../../../tools/lint-rules/src/plugin.ts";`,
      errors: [{ message: /tools\/lint-rules is run, never imported/ }],
    },
    {
      filename: inRepository("apps/server/src/a.ts"),
      code: `import { routeTable } from "../../../packages/contracts/src/index.ts";`,
      errors: [{ message: /import "@nothomealone\/contracts" by its package name/ }],
    },
  ],
});

tester.run("web-layers", plugin.rules["web-layers"], {
  valid: [
    {
      filename: inRepository("apps/web/src/router.tsx"),
      code: `import { CalendarPage } from "./surfaces/calendar/calendar-page.tsx";`,
    },
    {
      filename: inRepository("apps/web/src/surfaces/calendar/calendar-page.tsx"),
      code: `import { Frame } from "../../shell/frame.tsx";`,
    },
    {
      filename: inRepository("apps/server/src/main.ts"),
      code: `import { start } from "./server.ts";`,
    },
  ],
  invalid: [
    {
      filename: inRepository("apps/web/src/shell/frame.tsx"),
      code: `import { CalendarPage } from "../surfaces/calendar/calendar-page.tsx";`,
      errors: [{ message: /The shell frames the surfaces and never imports one/ }],
    },
    {
      filename: inRepository("apps/web/src/surfaces/calendar/calendar-page.tsx"),
      code: `import { ShoppingList } from "../shopping-list/shopping-list.tsx";`,
      errors: [{ message: /The calendar surface imports the shopping-list surface/ }],
    },
  ],
});
