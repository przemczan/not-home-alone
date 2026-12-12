# 0002: Modules are built into every release

Every module ships in every release, and switching one on or off is a
setting. Third-party plugins would need a later ADR.

- **Status:** agreed, 2026-12-12, in [Grilling: module contract and switching modules on or off](/tasks/0045fe92-cfde-47fd-abb1-c0e552ceff76).

## Context

The five initial modules and the later ones
([product 0012](../../product/decisions/0012-later-modules.md)) are all
written by the project. One container is the install goal
([product 0013](../../product/decisions/0013-accounts-modules-platform-candidates.md)).

## Decision

- A module is code in the monorepo, built into every release and loaded on
  every server.
- Whether a module is on or off is a setting of the instance
  ([0003](0003-switching-at-run-time.md)).
- Modules written and installed by third parties are out of scope; allowing
  them needs a later ADR.

## Reasons

- A plugin system needs a stable internal API, sandboxing and version checks.
  A family's server gets nothing from those today.
- Modules ship and update together, so one migration run and one backup
  cover them all.
- The module definition ([0001](0001-module-definition.md)) keeps a plugin
  possible later.

## Alternatives rejected

- **Plugins installed separately, each with its own version:** the costs
  above, and the install moves away from one container.
- **Built in now, with a plugin API designed now:** designs an API nobody uses
  yet.
