# the-office's stack against not-unreachable's, for a family hub

Each layer of the-office's stack beside not-unreachable's, marked carry over,
adapt or replace for a family hub on a small home server. Facts and trade-offs,
read on 2026-12-12; the choices are for "Grilling: stack, database and an API
for web and mobile".

## How to read this

- **Sources:** the-office at `main`, commit `29cb520934`; not-unreachable at
  `main`, commit `cfaf7b9512`. Paths are relative to each repository's root.
- **Marks:** **carry over** (take as it is), **adapt** (keep the idea, change
  the part), **replace** (take not-unreachable's or another choice). A mark is
  a lean for the grilling, not a decision.
- **Target:** a small home server, such as a Raspberry Pi with 2 GB of memory
  (an open question in the [README](../README.md#open-questions)).
- **Figures:** neither repository states memory or startup figures for its
  service (searched in both repos' `docs/` and `README.md`). Every such figure
  below is marked *estimate* unless it cites an upstream doc.
- **Code architecture** (module layout, switching modules, how live updates
  are pushed) is in [the-office-code-architecture.md](the-office-code-architecture.md).

## Summary

| Layer | the-office | not-unreachable | Lean |
| --- | --- | --- | --- |
| Monorepo and tooling | npm workspaces, Node 22, TS 7 | pnpm 12, Node 24, TS 7 | adapt |
| Server framework | NestJS 12 on Express 5 | Fastify 5 | adapt or replace |
| Database and migrations | PostgreSQL 18, Drizzle | SQLite, better-sqlite3, Drizzle | replace |
| Contracts and API style | zod 4, REST under `/api` | zod 4 route table, `/api/v1` | adapt |
| Web app | React 19, Vite 8, TanStack Router and Query | React 19, Vite 8, React Router 8, TanStack Query | carry over |
| Live updates transport | WebSocket (`ws`) | none | carry over, adapt catch-up |
| File storage | data folder on disk, metadata in Postgres | tus uploads to disk, Range downloads | adapt |
| Checks | oxlint, Prettier, Vitest, Playwright | the same, newer pins | carry over |

## Monorepo and tooling — adapt

- **the-office:** npm workspaces `apps/*`, `packages/*`, `tools/*` (root
  `package.json`); Node `22` (`.nvmrc`, `engines.node` `>=22.18 <23`);
  TypeScript `7.0.2`; the service builds with `tsc -b`, the web with
  `vite build`; 12 tools under `tools/`, including custom lint rules.
- **not-unreachable:** pnpm `12.22.0` (`packageManager`), workspaces
  `apps/*`, `packages/*`, `deploy/mount-helper` (`pnpm-workspace.yaml`); Node
  `24` (`.nvmrc`, `>=24.11 <25`); TypeScript `7.0.2`; `saveExact`,
  `minimumReleaseAge`, `strictDepBuilds` and Renovate (`docs/design/stack.md`).
- **Trade-offs:** the layout (apps plus a contracts package plus a design
  system package) is the same in both and fits. Node 24 is supported to April
  2028, Node 22 to April 2027 (`docs/design/stack.md`, "Runtime"). pnpm's
  blocked install scripts and release-age delay are supply-chain controls npm
  workspaces lack (same doc). A future mobile app could live in the same
  monorepo as another `apps/*` workspace sharing `packages/contracts`.

## Server framework — adapt or replace

- **the-office:** `@nestjs/common`, `@nestjs/core`,
  `@nestjs/platform-express` `12.2.0` on `express` `5.3.0`, with `rxjs`
  `7.8.2` and `reflect-metadata` (`apps/service/package.json`). One Node
  process hosts the API, the web app and the database connection
  (`docs/spec/5.1-shape.md`); it serves the web build itself
  (`apps/service/src/platform/web-app/`). Tests need SWC for decorator
  metadata (`unplugin-swc`, `@swc/core`).
- **not-unreachable:** `fastify` `5.12.8` with `@fastify/helmet`,
  `@fastify/rate-limit`, `@fastify/static` and `fastify-type-provider-zod`
  `7.0.0` (`apps/server/package.json`). One process serves `/api/v1/*` and
  the SPA (`apps/server/src/http/static-web.ts`). NestJS was rejected there
  (`docs/design/stack.md`, "Fastify 5").
- **Trade-offs:**
  - **Memory and startup:** Nest adds dependency injection, decorators and
    `rxjs` on top of Express; Fastify alone is lighter. *Estimate:* the
    difference is tens of MB of memory and under a few seconds of startup on
    a Raspberry Pi, small next to the database choice.
  - **Structure:** the-office's module layout leans on Nest modules and
    injection tokens (ports are abstract classes,
    `apps/service/docs/module-template.md`). Fastify has no injection
    container, so the layout would need plain constructor wiring or a small
    container.
  - **Adapt path:** Nest can run on Fastify (`@nestjs/platform-fastify`,
    upstream Nest docs), keeping the module layout with a lighter HTTP layer.
  - **Mobile app:** both serve plain HTTP and JSON; neither blocks it.

## Database and migrations — replace

- **the-office:** PostgreSQL `18.6`, pinned by digest (`docker-compose.yml`,
  `deploy/compose/docker-compose.yml`); `drizzle-orm` `0.45.4` with `pg`
  `8.23.1`, `drizzle-kit` `0.31.11`; SQL migrations in `apps/service/drizzle/`
  applied at start (`apps/service/src/platform/database/migrations.ts`);
  migrations only expand what the previous release reads (`AGENTS.md`).
- **not-unreachable:** one SQLite file opened with `better-sqlite3` `13.2.0`,
  WAL, `synchronous=NORMAL`, `foreign_keys=ON`, `busy_timeout=5000`
  (`apps/server/src/modules/platform/database.ts`); the same Drizzle pins;
  migrations in `apps/server/drizzle/`, run at startup after a
  `VACUUM INTO` backup (`apps/server/src/modules/platform/migrations.ts`,
  `backups.ts`); a daily backup timer keeps the last 7
  (`docs/design/stack.md`). Postgres was rejected there.
- **Trade-offs:**
  - **Memory:** Postgres is a second server; its default `shared_buffers` is
    128 MB (upstream PostgreSQL docs), plus a process per connection. SQLite
    runs inside the Node process. *Estimate:* SQLite saves 100–200 MB on a
    2 GB server.
  - **Install:** Postgres means Docker Compose or a system package and a
    password to manage (`docs/installation/research/the-office-compose-install.md`
    in this repo); SQLite is a file the service creates.
  - **Backups:** SQLite is one file copied with `VACUUM INTO`; Postgres needs
    `pg_dump` or a volume snapshot.
  - **Load:** one writer at a time in SQLite. *Estimate:* a family of a few
    members writing shopping items and chat messages is far below that limit.
  - **Carry-over cost:** Drizzle has the same pins in both, but schemas and
    queries use dialect-specific builders (`pg-core` vs `sqlite-core`), so
    the-office's table code doesn't move unchanged.
  - **Mobile app:** no effect; the API sits in front of either.

## Contracts and API style — adapt

- **the-office:** `packages/contracts`, zod `4.6.7`, one file per area
  (`packages/contracts/src/work.ts`, `events.ts`, …); REST under `/api`
  (`api.ts`), no version in the path; bodies parsed by `ContractPipe`
  (`apps/service/src/platform/http/contract-pipe.ts`); refusals are 422 with
  `reasons`; only adapters import contracts; user actions are also declared
  as Office actions for Agents (`office-actions.ts`). No OpenAPI.
- **not-unreachable:** `packages/contracts`, zod `4.6.7`, a route table of
  `defineRoute({method, path, access, responses, …})` with `path` typed
  `/api/v1/${string}` (`packages/contracts/src/route.ts`); errors are
  problem+json (`problem.ts`); validated by `fastify-type-provider-zod`.
  OpenAPI could be generated from the schemas later; not done
  (`docs/design/stack.md`).
- **Trade-offs:** shared zod contracts suit a TypeScript web app; a native
  mobile app in Swift or Kotlin can't import them, so it needs a published
  description (OpenAPI generated from zod) or a TypeScript-based mobile app.
  A version in the path (`/api/v1`) lets an old mobile app keep working after
  a server update; the-office has no versioning because its web app ships
  with the service. not-unreachable's route table puts the access level on
  each route, which a module contract can reuse. Office actions are specific
  to the-office's Agents and have no family-hub use.

## Web app — carry over

- **the-office:** React `19.3.1`, Vite `8.3.5`, `@tanstack/react-router`
  `1.170.46` (`apps/web/src/router.tsx`), `@tanstack/react-query` `5.104.5`,
  no client state library (`apps/web/package.json`); `packages/ui` wraps a
  `design-system/` of `.jsx` components and tokens.
- **not-unreachable:** React `19.3.1`, Vite `8.3.8`, `react-router` `8.5.2`,
  TanStack Query `5.108.2`, Tailwind `4.3.5` (`apps/web/package.json`);
  `packages/design-system` with Tailwind tokens (`docs/design/design-system.md`).
- **Trade-offs:** both are the same shape (React, Vite, TanStack Query, server
  state only); the difference is the router and the design system. The design
  system is decided elsewhere ([design-system](../../design-system/README.md)),
  so its Tailwind base may decide the styling. The web build is static files,
  so it costs the server nothing at run time.

## Live updates transport — carry over, adapt catch-up

- **the-office:** `ws` `8.22.0` on the service's own HTTP server at
  `/api/events` (`apps/service/src/platform/websocket/event-stream.ts`);
  message shapes in `packages/contracts/src/events.ts`. Details in
  [the-office-code-architecture.md](the-office-code-architecture.md#live-updates).
- **not-unreachable:** none; "No WebSockets" (`docs/security/review.md`), one
  polling query (`apps/web/src/admin/updates-settings.tsx`).
- **Trade-offs:** WebSocket gives both directions and works in native mobile
  apps; Server-Sent Events are one-way, plain HTTP, and pass proxies with less
  setup, but a native client needs a library. Either sits in the Node process.
  *Estimate:* an open socket per screen costs a few KB of memory each. The
  catch-up gap (events lost while offline) matters more for a phone than for
  the-office's desktop browser.

## File storage — adapt

- **the-office:** files under `<OFFICE_DATA_DIR>/attachments/`, metadata in
  Postgres (`apps/service/src/modules/work/adapters/filesystem/filesystem-attachment-files.ts`);
  Files spaces with local, S3 and SMB adapters behind one port
  (`apps/service/src/modules/files/`). Uploads are one `application/octet-stream`
  request (`packages/contracts`).
- **not-unreachable:** resumable tus uploads (`@tus/server` `2.4.7`) at
  `/api/v1/uploads`, 64 MiB chunks staged in `/var/lib/not-unreachable/uploads/`
  (`docs/install.md`); Range downloads with ETag
  (`apps/server/src/modules/files/download.ts`). Its backups skip resource
  files (`docs/design/stack.md`).
- **Trade-offs:** resumable uploads suit phones on poor signal; a storage port
  keeps a later move to a NAS open. Chat images live beside the database, so
  backups must cover the files too, which neither project's backup does today.

## Checks — carry over

- **the-office:** oxlint `1.89.0` with custom module-boundary rules
  (`tools/lint-rules`), Prettier `3.9.10`, Vitest `5.0.5`, Playwright
  `1.64.1`; tests need a real Postgres (`apps/service/docs/testing.md`).
- **not-unreachable:** oxlint `1.94.0` type-aware, Prettier `3.10.1`, Vitest
  `5.1.1` with `fastify.inject()` on in-memory SQLite, Playwright `1.65.1`
  (`docs/design/stack.md`, root `package.json`).
- **Trade-offs:** the same tools; with SQLite, tests need no database server.
  The-office's boundary lint rules enforce the module layout and are worth
  carrying with it.
