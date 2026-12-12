# 0011: pnpm on Node 24, with oxlint, a type check, Prettier, Vitest and Playwright

The monorepo uses pnpm workspaces on Node 24 LTS. Its checks are type-aware
oxlint with the boundary rules, a separate type check, Prettier, Vitest and
Playwright.

- **Status:** agreed, 2026-12-12, in [Grilling: stack, database and an API for web and mobile](/tasks/06f3d974-b038-4e70-a8cd-8f5b39855748).

## Context

the-office uses npm workspaces on Node 22; not-unreachable uses pnpm on
Node 24 with supply-chain settings. Both use oxlint, Prettier, Vitest and
Playwright ([the-office-stack.md](../research/the-office-stack.md#checks--carry-over)).

## Decision

- **Workspaces:** pnpm, laid out as `apps/*` (server, web, later mobile) and
  `packages/*` (contracts, design system, translations).
- **Runtime:** Node 24 LTS.
- **Checks:**
  - **lint:** oxlint, type-aware, with the boundary rules of
    [0004](0004-module-layers.md);
  - **type check:** `tsc --noEmit`, a check of its own next to lint;
  - **format:** Prettier;
  - **unit and API tests:** Vitest, with `fastify.inject()` on in-memory
    SQLite ([0002](0002-sqlite-database.md));
  - **end-to-end:** Playwright;
  - **OpenAPI up to date:** fails when the committed OpenAPI file no longer
    matches the route table ([0006](0006-api-shape-and-versioning.md)).
  - **API described:** fails, naming each place by its JSON pointer, when a
    route, parameter, request body, response or schema field of the OpenAPI
    file has no description
    ([0016](0016-api-documented-for-others.md)).

## Reasons

- The same tools as both reference projects.
- pnpm blocks dependency install scripts and can delay fresh releases,
  controls npm lacks.
- Node 24 is supported to April 2028, Node 22 only to April 2027.
- A separate type check reports type errors even when lint rules change.
- Tests need no database server.

## Alternatives rejected

- **npm workspaces and Node 22, as in the-office:** fewer supply-chain
  controls and a shorter support window.
