# 0004: Four layers per server module, wired in plain code, with boundary lint rules

Each server module keeps the-office's four layers (domain, ports, application,
adapters). Its ports are bound in one composition root per module, and lint
rules carried from the-office enforce the boundaries.

- **Status:** agreed, 2026-12-12, in [Grilling: stack, database and an API for web and mobile](/tasks/06f3d974-b038-4e70-a8cd-8f5b39855748).

## Context

the-office lays out each module as a bounded context with `domain/`,
`ports/`, `application/` and `adapters/`, with ports as Nest injection
tokens. not-unreachable uses a lighter `routes`/`service`/`repository` per
feature ([the-office-code-architecture.md](../research/the-office-code-architecture.md#module-layout--adapt)).
Without Nest ([0003](0003-fastify-server.md)) there is no container to bind
ports. Modules must be switchable ([modules](../../modules/README.md)).

## Decision

- **Layout:** `apps/server/src/modules/<module>/` holds `domain/`, `ports/`,
  `application/` and `adapters/` (`http/`, `sqlite/`, `events/`, …), and
  shared plumbing lives in `apps/server/src/platform/`.
- **Root files:** `index.ts` is the module's only public entry; a
  `<module>.module.ts` composition root builds the adapters and passes them
  to the application services' constructors. No injection container.
- **How modules talk:** through another module's application services from
  its `index.ts`, or by subscribing to its domain events. Services save first
  and publish after.
- **Lint rules carried from the-office** (`tools/lint-rules`), renamed for
  NotHomeAlone:
  - `module-boundaries`: layers import only inward (adapters → application
    → ports → domain); another module is reached only through its
    `index.ts` (and a domain-only entry for pure values); the platform never
    imports a module; layers never import the composition root; a module
    holds only its layers and root files.
  - `workspace-boundaries`: an app is never imported by another workspace,
    and a package only by its name, never by a path into it; shared code
    lives in a package under `packages/`.
  - `web-layers`: the web app's `src/api/`, `src/shell/` and
    `src/surfaces/<surface>/` import only downward, and surfaces never import
    each other.
  - Only adapters import `@nothomealone/contracts`, so the API's shape stays
    out of the domain.
- The rules' Nest-specific parts (a domain importing `index.ts` loads a Nest
  module) become plain import rules.

## Reasons

- A module's surface is in one place, which the module switch and the module
  contract can gate ([modules](../../modules/README.md)).
- Contracts at the adapter edge let `/api/v1` and a later `/api/v2` map to the
  same domain ([0006](0006-api-shape-and-versioning.md)).
- Plain constructor wiring is explicit and needs no decorators.
- Lint rules keep the layout from eroding as modules are added.

## Alternatives rejected

- **not-unreachable's routes, service and repository:** fewer files per use
  case, but no ports to swap storage and no enforced boundaries between
  modules.
- **Four layers with a small container (such as awilix):** another dependency
  and indirection, where a composition root per module is enough.
