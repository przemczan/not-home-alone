import { createRoute } from "@tanstack/react-router";
import { i18n } from "../src/shell/i18n.ts";
import type { WebSurface } from "../src/shell/surfaces.ts";

/**
 * A module's web surface for the tests alone: only test files import this file, so it stays out
 * of the build. Its key matches the server's fixture module.
 */
export const FIXTURE_KEY = "fixture-notes";

for (const [language, name] of [
  ["en", "Fixture notes"],
  ["pl", "Notatki testowe"],
] as const) {
  i18n.addResourceBundle(language, FIXTURE_KEY, { name });
}

function FixturePage() {
  return <h1>Fixture notes page</h1>;
}

export const fixtureSurface: WebSurface = {
  key: FIXTURE_KEY,
  navLabelKey: `${FIXTURE_KEY}:name`,
  navIcon: "notebook-pen",
  routes: (parent) => [
    createRoute({ getParentRoute: () => parent, path: "/", component: FixturePage }),
  ],
  liveQueries: { [`${FIXTURE_KEY}.note-added`]: () => [[FIXTURE_KEY]] },
};
