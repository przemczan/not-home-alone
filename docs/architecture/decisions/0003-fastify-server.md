# 0003: Fastify 5 with zod route validation

The server is Fastify 5, validating every route against its zod contract
through `fastify-type-provider-zod`. NestJS is not used.

- **Status:** agreed, 2026-12-12, in [Grilling: stack, database and an API for web and mobile](/tasks/06f3d974-b038-4e70-a8cd-8f5b39855748).

## Context

the-office runs NestJS 12 on Express 5; not-unreachable runs Fastify 5 with
`fastify-type-provider-zod`, `@fastify/helmet`, `@fastify/rate-limit` and
`@fastify/static`, and rejected NestJS
([the-office-stack.md](../research/the-office-stack.md#server-framework--adapt-or-replace)).

## Decision

- **Fastify 5** hosts the API under `/api/v1` ([0006](0006-api-shape-and-versioning.md)),
  the live updates socket, uploads, and the web app's static build, in one
  process.
- Routes are registered from the contracts' route table and validated by
  `fastify-type-provider-zod`.
- Security headers, rate limits and static files use Fastify's own plugins,
  as in not-unreachable.
- No injection container: each module wires its ports in plain code
  ([0004](0004-module-layers.md)).

## Reasons

- Lighter than Nest on a 2 GB server ([0001](0001-minimum-target-server.md)):
  no decorators, `reflect-metadata` or `rxjs`, and no SWC step in tests.
- not-unreachable already proves the route-table and zod pattern on Fastify.
- `fastify.inject()` makes API tests fast without a listening port.

## Alternatives rejected

- **NestJS on Fastify:** keeps Nest modules and injection, but its container
  isn't needed for small modules wired in plain code.
- **NestJS on Express, as in the-office:** the heaviest option, for no gain
  in a family hub.
