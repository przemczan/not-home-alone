# 0001: One typed module definition per module, plus a web surface

Each module exports one typed definition from its server `index.ts` and
registers a web surface under the same key. The platform reads only these.

- **Status:** Amended by [0017](0017-links-as-built.md), 2026-12-16: one
  link target per module. Agreed 2026-12-12, in [Grilling: module contract and switching modules on or off](/tasks/0045fe92-cfde-47fd-abb1-c0e552ceff76).

## Context

[product 0014](../../product/decisions/0014-module-contract-needs.md) lists
what a module can bring: screens and navigation, data, notifications, Today
cards, links, settings and part switches, search results. A server module has
four layers and one public `index.ts`
([architecture 0004](../../architecture/decisions/0004-module-layers.md));
routes live in one contract table
([architecture 0006](../../architecture/decisions/0006-api-shape-and-versioning.md))
and modules declare the events that reach screens
([live-updates 0001](../../live-updates/decisions/0001-websocket-with-replay.md)).

## Decision

- **Server:** each module exports one typed **module definition** from its
  `index.ts`. It is data plus handlers: key, name, permissions with role
  defaults ([0010](0010-permissions-and-role-defaults.md)), its routes from the
  contract table, live update event types, notification types, Today cards,
  search, link targets ([0008](0008-links-between-modules.md)), family and
  member settings, part switches, a member-removed handler
  ([0012](0012-removed-member-handler.md)) and a delete-data handler
  ([0006](0006-data-of-a-switched-off-module.md)).
- **Web app:** each module registers a **web surface** under the same key:
  its navigation entry, screens, Today card and settings screen.
- **Shared packages:** its routes and event shapes in `packages/contracts`,
  and its own translation namespace in `packages/translations`.
- The platform never imports a module's internals, only its `index.ts`
  (architecture 0004).

The checklist every module meets is in the [spec](../spec.md#the-module-contract).

## Reasons

- The type checker enforces the contract, so it works as a checklist.
- Adding a module means adding its definition and surface; no other module
  changes.
- One place lists everything the switch has to gate
  ([0003](0003-switching-at-run-time.md)).

## Alternatives rejected

- **Convention only (folder and file names, no definition):** nothing checks
  that a module brings what it must, and the contract is spread over names.
- **Each module wires itself into the platform's registries:** the platform
  loses the single list it needs to gate a module, and modules reach into
  platform internals.
