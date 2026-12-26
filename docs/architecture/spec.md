# Architecture spec

NotHomeAlone's stack and code architecture: one Node process with one SQLite
file and one data volume, serving a versioned API that the web app and a
future native mobile app share. What only code can answer is in the
[README](README.md#handed-to-the-build).

## Target

- A 64-bit server with 2 GB of memory, such as a Raspberry Pi 4 or 5, on
  arm64 or x86-64 ([0001](decisions/0001-minimum-target-server.md)).
- The app's memory baseline, and the rule that a part adding more than 50 MB
  measures again ([0019](decisions/0019-memory-baseline.md)).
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
| Files | disk in the data volume, write-once storage port, tus and Range | [0008](decisions/0008-file-storage.md), [0017](decisions/0017-write-once-storage-port.md) |
| Web app | React 19, Vite, TanStack Router and Query | [0005](decisions/0005-web-app-stack.md) |
| Translations | i18next, JSON per language | [0012](decisions/0012-translations.md) |
| Checks | oxlint, `tsc --noEmit`, Prettier, Vitest, Playwright | [0011](decisions/0011-checks-and-tooling.md) |

## Layout

- `apps/server`, `apps/web`, and `apps/mobile`, the mobile app's Gradle
  build ([mobile-app 0001](../mobile-app/decisions/0001-kmp-project-layout.md)).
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

## Storage port

([0008](decisions/0008-file-storage.md), [0017](decisions/0017-write-once-storage-port.md))

The port lives in `apps/server/src/platform/storage/`, and modules get it as
`ModulePlatform.files`.

- **Files folder:** `files/`, `files-incoming/` and `backups/` sit in the files
  root, `<data>` unless an admin chooses a files folder in Settings › Files
  ([0008](decisions/0008-file-storage.md#amendment-2026-12-20-a-files-folder)).
- **Write-once:** an upload lands in `<files root>/files-incoming/` on the same
  filesystem, then is renamed to `<files root>/files/<id>` read-only, before its row
  is committed; it is never written again, and a new version is a new ID. So a
  snapshot's hard links cost no space
  ([installation 0006](../installation/decisions/0006-update-rollback-with-files.md),
  [0007](../installation/decisions/0007-backups.md)).
- **Held deletions:** deleting a file adds a pending deletion row with the row
  removal; the port unlinks it later, never while a snapshot holds the port.
  So every file a snapshot's database names is in it.
- **Start sweep:** unlinks pending files, removes files with no row and clears
  `files-incoming/`, after a crash or a restore alike.
- **Downloads:** `GET` and `HEAD /api/v1/files/:fileId` stream a file through
  the port to members of its family. A single byte range answers 206; several
  ranges or a malformed `Range` answer the whole file. The file's ID is its
  strong ETag, for `If-None-Match` and `If-Range`, with
  `Cache-Control: private, no-cache` so nothing stays readable after sign-out.
  Another family's file answers 404, as an unknown one does.
  A file a module owns (`ModuleDefinition.files.owns`, on or off) answers 404
  here too: only that module's own route serves it, so its rules decide who
  reads it. Avatars keep this route.
- **Forced attachment:** `sendStoredFile` takes `{ disposition: "attachment" }`,
  which a module's route uses to send every file as a download, whatever its
  type; Helmet's `nosniff` is on every answer.
- **Unclaimed uploads:** a finished upload no module claimed is deleted, file
  included, when it expires (24 hours) and when its member is removed; the
  deletions are held like any other.
- **Upload limit:** a `413 upload-too-large` from tus creation carries
  `Tus-Max-Size`, so members, who can't read the admin-only settings, learn the
  limit.

## API lifecycle

- **Versions:** additive changes stay in a version; a breaking change opens
  the next one ([0006](decisions/0006-api-shape-and-versioning.md)). An old
  version is kept at least 12 months after the release that adds the next,
  and retired only by a release whose notes say so
  ([0013](decisions/0013-api-version-lifetime.md)).
- **Telling apps:** a public `GET /api/meta` answers the API versions the
  server speaks and its release; an old version's responses carry
  `Deprecation` and `Sunset`; a retired one answers `410 Gone`, type
  `api-version-retired` ([0014](decisions/0014-telling-old-apps-to-update.md)).
- **OpenAPI file:** the committed file of each live version is attached to
  each GitHub Release, listed in the signed `SHA256SUMS`, and served publicly
  at `/api/v<n>/openapi.json` ([0015](decisions/0015-openapi-file-published.md)).
- **For others:** that file, with a description on every route and field, is
  the API's documentation; the version rules are its stability promise
  ([0016](decisions/0016-api-documented-for-others.md)).

## The mobile app

A native mobile app comes later; its code is out of scope. It uses the same
`/api/v1` as the web app, with a client generated from the published OpenAPI
file, a bearer token on the same sessions, the same live updates socket and
tus uploads ([0006](decisions/0006-api-shape-and-versioning.md#how-a-native-mobile-app-uses-it)).
At start it checks `GET /api/meta` and tells the member to update the app or
the server when they share no API version. Its stack and how it does each of
these is in [mobile-app/spec.md](../mobile-app/spec.md); how push reaches it
is in [notifications 0008](../notifications/decisions/0008-mobile-app-push.md).

## Connections to outside services

Built on the server, but for Home Assistant's integration. What a family can
connect is in [integrations](../integrations/spec.md); this is what the
architecture gives it
([0018](decisions/0018-webhooks-and-home-assistant-later.md),
[0022](decisions/0022-webhooks-and-connections.md)):

- Event shapes are public, versioned with the API in `packages/contracts`,
  and carry IDs, not whole records.
- One platform call, made in the module's transaction, records an event for
  webhooks and publishes it live after the commit.
- Webhooks is a module that delivers from a durable outbox, signed with HMAC.
- Home Assistant's integration lives in its own repository, on the REST API and
  `/api/v1/events`, with an integration session
  ([accounts 0031](../accounts-and-access/decisions/0031-connections.md)).
- A route refuses connections unless the route table opens it.
- The MCP server for assistants runs in the same process at `/mcp`, with its
  sign-in at `/oauth/` and `/.well-known/`. Each module brings its own actions.
