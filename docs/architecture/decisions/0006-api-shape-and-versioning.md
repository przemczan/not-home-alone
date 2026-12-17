# 0006: One versioned REST API for the web app and the mobile app

The web app and a future native mobile app use the same REST and JSON API under
`/api/v1`. It is declared once as a zod route table, with a committed OpenAPI
file generated from it.

- **Status:** agreed, 2026-12-12, in [Grilling: stack, database and an API for web and mobile](/tasks/06f3d974-b038-4e70-a8cd-8f5b39855748).

## Context

the-office serves REST under `/api` with no version, since its web app ships
with the service. not-unreachable declares a zod route table with paths typed
`/api/v1/...` and problem+json errors
([the-office-stack.md](../research/the-office-stack.md#contracts-and-api-style--adapt)).
A native app in Swift or Kotlin can't import zod schemas, and an installed
phone app may be older than the server it talks to.

## Decision

- **Shape:** REST with JSON bodies under `/api/v1`. A request labelled
  `application/json` with no bytes has no body, as one with no media type: a
  generated client may label a bodiless PUT or DELETE so, and the Android
  app's did (`apps/server/src/platform/http/json-body.ts`).
- **One route table** in `packages/contracts`: each route declares its
  method, path, access level, and request and response zod schemas. The
  server registers routes from it ([0003](0003-fastify-server.md)) and the web
  app's client is typed from it.
- **Errors** are `application/problem+json`; a refused action carries every
  reason.
- **OpenAPI:** an OpenAPI file is generated from the route table and
  committed in `packages/contracts`. A check fails when the committed file no
  longer matches the route table ([0011](0011-checks-and-tooling.md)), so a
  mobile client is never built from a stale spec.
- **Versioning:** additive changes (new routes, new optional fields) stay in
  `v1`. A breaking change opens `/api/v2`, and `v1` keeps working for older
  mobile apps until a later ADR retires it. Contracts are mapped in adapters
  only ([0004](0004-module-layers.md)), so both versions map to one domain.

## How a native mobile app uses it

- It calls the same `/api/v1` routes as the web app; there is no separate
  mobile API.
- It generates its client from the committed OpenAPI file, or imports
  `packages/contracts` directly if it is built in TypeScript.
- It authenticates with a bearer token on the same sessions as the web app
  ([0007](0007-mobile-app-authentication.md)), receives live updates on the
  same socket ([live-updates 0001](../../live-updates/decisions/0001-websocket-with-replay.md)),
  and uploads files over tus ([0008](0008-file-storage.md)).
- An old app keeps working across server updates because `v1` stays.

## Reasons

- One API means one set of permission checks and one set of tests.
- The access level on each route gives the module contract a place for
  permissions ([modules](../../modules/README.md)).
- A committed, checked OpenAPI file gives native clients a stable source.

## Alternatives rejected

- **REST under `/api` with no version, as in the-office:** breaks installed
  mobile apps on the first incompatible change.
- **GraphQL or tRPC:** tRPC is TypeScript-only; GraphQL adds a second
  schema language and caching model for a small API.
