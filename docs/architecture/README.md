# Architecture

NotHomeAlone's stack and code architecture, starting from the-office's, and
an API that a future native mobile app can use.

- [spec.md](spec.md): the chosen stack, code layout and data, and how the mobile app uses the API.

## Decisions

- [0001-minimum-target-server.md](decisions/0001-minimum-target-server.md): a 64-bit server with 2 GB, such as a Raspberry Pi 4 or 5.
- [0002-sqlite-database.md](decisions/0002-sqlite-database.md): SQLite with Drizzle, migrations at start after a snapshot.
- [0003-fastify-server.md](decisions/0003-fastify-server.md): Fastify 5 with zod route validation, no NestJS.
- [0004-module-layers.md](decisions/0004-module-layers.md): four layers per module, plain wiring, boundary lint rules.
- [0005-web-app-stack.md](decisions/0005-web-app-stack.md): React, Vite, TanStack Router and TanStack Query.
- [0006-api-shape-and-versioning.md](decisions/0006-api-shape-and-versioning.md): one REST API under `/api/v1` for web and mobile, with OpenAPI.
- [0007-mobile-app-authentication.md](decisions/0007-mobile-app-authentication.md): one session, as a cookie or a bearer token.
- [0008-file-storage.md](decisions/0008-file-storage.md): files on disk in the data volume, tus uploads, Range downloads.
- [0009-backups-cover-files.md](decisions/0009-backups-cover-files.md): a backup holds the database and the files together.
- [0010-family-key.md](decisions/0010-family-key.md): `family_id` on every module table.
- [0011-checks-and-tooling.md](decisions/0011-checks-and-tooling.md): pnpm, Node 24, oxlint, type check, Prettier, Vitest, Playwright.
- [0012-translations.md](decisions/0012-translations.md): i18next with JSON files per language.
- Live updates transport: [live-updates 0001](../live-updates/decisions/0001-websocket-with-replay.md).

## Research

- [the-office-stack.md](research/the-office-stack.md): the-office's stack against not-unreachable's, layer by layer, marked carry over, adapt or replace.
- [the-office-code-architecture.md](research/the-office-code-architecture.md): the-office's module layout and live updates push, and what they imply for switching modules.

## Links

- [Docs index](../README.md)
- [modules](../modules/README.md), [live-updates](../live-updates/README.md), [installation](../installation/README.md).
- Reference: the-office's `AGENTS.md`, `apps/service/docs/module-template.md` and `tools/lint-rules/`.
- Reference: not-unreachable's `docs/design/stack.md` (Fastify, SQLite, one process serving the API and the web app).

## Open questions

- How long is `/api/v1` kept once `/api/v2` exists, and how is an old mobile app told to update? (Grilling)
- Where is the OpenAPI file published for a mobile app built outside this repository, and is the API documented for others? (Grilling)
- How does the storage port keep files write-once ([installation 0006](../installation/decisions/0006-update-rollback-with-files.md)), and hold deletions while a snapshot links files, so every file a snapshot's database names is in it? (Task)
- Outgoing webhooks and Home Assistant ([product 0013](../product/decisions/0013-accounts-modules-platform-candidates.md)), later: how do they fit the API and domain events? (Grilling)

## Handed to the build

These Prototype questions need code, so they left Open questions: the user
decided they become the first Task of the first build Initiative, with code
that stays, not a throwaway prototype. The hand-off Task of
[NotHomeAlone: finish spec and design](/work/initiatives/eb30c590-2d94-412f-be35-43f43d5b6a83)
carries them there.

- Do the module contract and the live updates fit the chosen architecture, in a walking skeleton? (Prototype)
- How much memory does the chosen stack use idle and under a family's load on a 2 GB Raspberry Pi? The research notes only estimate it. (Prototype)
