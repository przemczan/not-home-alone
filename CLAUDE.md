# NotHomeAlone: project guidance

How to build and run the checks is in the [README](README.md#develop); the docs are in
[docs](docs/README.md).

## Module maps

A `MAP.md` says what a part of the code owns, what it talks to and its traps. Before you change a
part that has one, read it. Update it in the same change when what the part owns, what it talks to
or a trap changed. These folders have one:

- `apps/server/src/modules/location/`
- `apps/server/src/platform/`
- `apps/web/src/surfaces/location/`
- `apps/web/src/shell/`
- `apps/mobile/shared/src/commonMain/kotlin/com/nothomealone/`: `location/`, `shell/`, `ui/` and
  `tasks/` (rewards included), each with the Android and iOS code of the same part

## UI of the mobile app

- Before you design, build or review a screen of `apps/mobile`, read the
  [UI guidelines](docs/mobile-app/ui-guidelines.md) and follow them. Go through their checklist
  before you finish.
- A change that needs a rule broken changes the guidelines first, not only the screen.

## Tests

- Keep every test quick: well under a second, since the suite runs thousands of them in parallel.
- Write only the tests that are needed: one for each critical path and the edge cases that matter.
  Fewer, sharper tests keep the suite fast and easy to maintain.
- Prefer a small fixture and a sample of cases to an exhaustive scan or a large fixture, whenever
  the sample proves the same thing. Run one full check at most, where only the full check proves
  what the test is for.
- The server's and the web app's test files share their worker's modules, globals and page, so leave
  none of them changed: restore every stub, spy and faked timer. A file that can't, such as one that
  calls `vi.mock`, goes in `isolatedTestFiles` in its app's `vitest.config.ts`, with the reason.
- Fix a slow test by making it do less work, not by raising its timeout.

## When you change X, also update Y

Generated files are committed: run the command, then commit what it writes. Never edit them by hand.

- **Database schema:** generate a migration as [migrations.md](docs/architecture/migrations.md)
  says, and commit its SQL, journal entry and snapshot.
- **Texts in `packages/translations/locales/`:** `pnpm translations:mobile`.
- **Contracts or routes:** `pnpm openapi`, then `pnpm mobile:api`.
- **Design tokens:** edit `packages/design-system/tokens/tokens.json`, or
  `packages/design-system/scripts/build-tokens.ts` for what isn't a token. Then run
  `pnpm --filter @nothomealone/design-system tokens`, which writes `tokens.css`, `theme.css`, the
  token reference in the package's README, and the app's `Tokens.kt` and fonts. If `theme.css`
  changed, also run `pnpm vitest run packages/design-system/scripts/build-tokens.test.ts -u` for its
  snapshot.
- **Icons the mobile app uses:** `pnpm --filter @nothomealone/design-system mobile-icons`.
- **How a mobile screen looks:** `pnpm mobile:screenshots`, then review the images
  ([apps/mobile](apps/mobile/README.md)).
- **A new URL in the web bundle:** `ALLOWED_URLS` in `packages/design-system/test/no-cdn.test.ts`,
  with its reason.
- **A web page or form outside the usual layout:** the lists in `apps/web/src/consistency.test.ts`,
  with the reason.
- **A new module:** the module lists in these tests:
  - `apps/server/src/platform/modules/modules-routes.test.ts`
  - `apps/server/src/modules/accounts/adapters/http/member-permissions-routes.test.ts`
  - `apps/server/src/platform/storage/file-settings-routes.test.ts`, if it stores files
  - `e2e/shell.spec.ts` and `e2e/screens.spec.ts`
  - `e2e/today.spec.ts`, if it has a Today card
- **e2e specs:** every spec shares the first admin, who stays in Polish. For English, make a member
  of your own and call `useEnglish` (`e2e/support/tasks.ts`) on their page.
