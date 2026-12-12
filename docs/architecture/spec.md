# Architecture spec

NotHomeAlone's stack and code architecture: one Node process with one SQLite
file and one data volume, serving a versioned API that the web app and a
future native mobile app share. The open questions are in the [README](README.md#open-questions).

## Target

- A 64-bit server with 2 GB of memory, such as a Raspberry Pi 4 or 5, on
  arm64 or x86-64 ([0001](decisions/0001-minimum-target-server.md)).
- One Node 24 process serves the API, the web app's static build, live
  updates and uploads, and opens the database.
- It installs with a script and a helper service
  ([installation](../installation/spec.md)).

## Stack

| Part | Choice | ADR |
| --- | --- | --- |
| Monorepo | pnpm workspaces, Node 24 LTS, TypeScript | [0011](decisions/0011-checks-and-tooling.md) |
| Server | Fastify 5, routes validated by zod | [0003](decisions/0003-fastify-server.md) |
| Database | SQLite (better-sqlite3, WAL), Drizzle, migrations at start | [0002](decisions/0002-sqlite-database.md) |
| API | REST and JSON under `/api/v1`, zod route table, OpenAPI | [0006](decisions/0006-api-shape-and-versioning.md) |
| Sessions | server-side; cookie in browsers, bearer token in native apps | [0007](decisions/0007-mobile-app-authentication.md) |
| Live updates | WebSocket with numbered events and replay | [live-updates 0001](../live-updates/decisions/0001-websocket-with-replay.md) |
| Files | disk in the data volume, storage port, tus and Range | [0008](decisions/0008-file-storage.md) |
| Web app | React 19, Vite, TanStack Router and Query | [0005](decisions/0005-web-app-stack.md) |
| Translations | i18next, JSON per language | [0012](decisions/0012-translations.md) |
| Checks | oxlint, `tsc --noEmit`, Prettier, Vitest, Playwright | [0011](decisions/0011-checks-and-tooling.md) |

## Layout

- `apps/server`, `apps/web`, and later the mobile app as another `apps/*`.
- `packages/contracts` (route table, event shapes, committed OpenAPI file),
  `packages/translations`, and the design system package
  ([design-system](../design-system/README.md)).

## Code architecture

- Features are [modules](../modules/spec.md) that can be switched on or off.
- A server module has `domain/`, `ports/`, `application/` and `adapters/`,
  one public `index.ts` and a composition root wiring ports in plain code;
  lint rules enforce the boundaries ([0004](decisions/0004-module-layers.md)).
- Modules talk through each other's application services or domain events;
  shared plumbing is in `apps/server/src/platform/`.
- Every module table carries `family_id`, and the adapters filter by it
  ([0010](decisions/0010-family-key.md)).

## Data

- One SQLite file and a `files/` folder in the data volume.
- Migrations run at start, each in a transaction, after a `VACUUM INTO`
  snapshot; a failed migration stops the start
  ([0002](decisions/0002-sqlite-database.md)).
- A backup holds the database and the files together
  ([0009](decisions/0009-backups-cover-files.md)); how and where stays with
  [installation](../installation/README.md).

## The mobile app

A native mobile app comes later; its code is out of scope. It uses the same
`/api/v1` as the web app, with a client generated from the committed OpenAPI
file, a bearer token on the same sessions, the same live updates socket and
tus uploads ([0006](decisions/0006-api-shape-and-versioning.md#how-a-native-mobile-app-uses-it)).
