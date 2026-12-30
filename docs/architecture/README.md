# Architecture

NotHomeAlone's stack and code architecture, starting from the-office's, and
the API that the web app and the native mobile app use.

- [spec.md](spec.md): the chosen stack, code layout and data, the storage port, the API lifecycle, how the mobile app uses the API, and connections to outside services.
- [migrations.md](migrations.md): adding a database migration, and rebuilding drizzle-kit's snapshots after merging main into a branch.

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
- [0013-api-version-lifetime.md](decisions/0013-api-version-lifetime.md): an old API version kept at least 12 months after the next one.
- [0014-telling-old-apps-to-update.md](decisions/0014-telling-old-apps-to-update.md): public `GET /api/meta`, `Deprecation` and `Sunset` headers, `410 Gone` when retired.
- [0015-openapi-file-published.md](decisions/0015-openapi-file-published.md): the OpenAPI file attached to each release and served by the instance.
- [0016-api-documented-for-others.md](decisions/0016-api-documented-for-others.md): the API documented for others by its described OpenAPI file.
- [0017-write-once-storage-port.md](decisions/0017-write-once-storage-port.md): files written once, deletions held during a snapshot.
- [0018-webhooks-and-home-assistant-later.md](decisions/0018-webhooks-and-home-assistant-later.md): three rules keep webhooks and Home Assistant possible later; 0022 builds on them.
- [0019-memory-baseline.md](decisions/0019-memory-baseline.md): the memory baseline in a 2 GB container, and the 50 MB rule for later parts.
- [0020-email.md](decisions/0020-email.md): email goes out only when an admin has set a mail server; three uses, one port, one layout.
- [0021-migration-tags-and-snapshot-chain.md](decisions/0021-migration-tags-and-snapshot-chain.md): timestamp migration tags, a tag that has run never changes, one head snapshot after a merge.
- [0022-webhooks-and-connections.md](decisions/0022-webhooks-and-connections.md): one call records an event for the socket and the outbox; routes closed to connections; `/mcp` and OAuth outside `/api/`.
- Live updates transport: [live-updates 0001](../live-updates/decisions/0001-websocket-with-replay.md).

## Research

- [the-office-stack.md](research/the-office-stack.md): the-office's stack against not-unreachable's, layer by layer, marked carry over, adapt or replace.
- [the-office-code-architecture.md](research/the-office-code-architecture.md): the-office's module layout and live updates push, and what they imply for switching modules.
- [memory-baseline-run.md](research/memory-baseline-run.md): how the memory baseline was measured, how to rerun it, and every figure.
- [checks-duration.md](research/checks-duration.md): why the project's checks take so long, measured step by step, and the options to speed them up in a recommended order.

## Links

- [Docs index](../README.md)
- [modules](../modules/README.md), [live-updates](../live-updates/README.md), [installation](../installation/README.md).
- [mobile-app](../mobile-app/README.md): the native mobile app's stack, on the API described here.
- Reference: the-office's `AGENTS.md`, `apps/service/docs/module-template.md` and `tools/lint-rules/`.
- Reference: not-unreachable's `docs/design/stack.md` (Fastify, SQLite, one process serving the API and the web app).

## Open questions

None.

## Handed to the build

These Prototype questions need code, so they left Open questions: the user
decided they become the first Task of the first build Initiative, with code
that stays, not a throwaway prototype. They are part 1 of the
[build plan](../build-plan.md#1-walking-skeleton), the walking skeleton, which
writes the measured memory baseline as an architecture ADR.

- Do the module contract and the live updates fit the chosen architecture, in a walking skeleton? (Prototype)
  **Answered:** yes. The shopping list is built and switched only through the
  contract ([modules 0013](../modules/decisions/0013-module-contract-as-built.md)),
  and the live updates missed no event under a family's load or a stress load
  ([0019](decisions/0019-memory-baseline.md#the-live-updates)).
- How much memory does the chosen stack use idle and under a family's load on a 2 GB Raspberry Pi? The research notes only estimate it. (Prototype)
  **Answered** in [0019](decisions/0019-memory-baseline.md): about 105 MiB
  under a family's load and 265 MiB at a stress peak, natively on x64. This
  was measured in a container capped at 2 GB, with arm64 under emulation, not
  on a real Pi. Measure it again on a real 2 GB Raspberry Pi with
  [`tools/load`](../../tools/load/README.md).
