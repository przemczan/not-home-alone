# 0005: React, Vite, TanStack Router and TanStack Query for the web app

The web app carries over the-office's stack: React 19, Vite, TanStack Router
and TanStack Query, with no client state library.

- **Status:** agreed, 2026-12-12, in [Grilling: stack, database and an API for web and mobile](/tasks/06f3d974-b038-4e70-a8cd-8f5b39855748).

## Context

the-office and not-unreachable share React 19, Vite and TanStack Query; they
differ in the router and the design system
([the-office-stack.md](../research/the-office-stack.md#web-app--carry-over)).
The web app is an installable PWA, and the shopping list works offline
([product 0011](../../product/decisions/0011-across-modules.md)).

## Decision

- **React 19** and **Vite**, built to static files the server serves.
- **TanStack Router** for type-safe routes and **TanStack Query** for server
  state; no client state library.
- Laid out as `src/api/`, `src/shell/` and `src/surfaces/<surface>/`, enforced
  by the `web-layers` lint rule ([0004](0004-module-layers.md)).
- **Styling** follows the [design-system](../../design-system/README.md)
  decisions; this ADR doesn't choose it.

## Reasons

- The-office proves the router and query pair; typed routes catch broken
  links at build time.
- Server state only, refreshed by live updates
  ([live-updates 0001](../../live-updates/decisions/0001-websocket-with-replay.md)),
  keeps the server the one source of truth.
- A static build costs the server nothing at run time
  ([0001](0001-minimum-target-server.md)).

## Alternatives rejected

- **React Router, as in not-unreachable:** works, but with weaker typing of
  route parameters and search.
