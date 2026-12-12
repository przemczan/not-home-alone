# 0009: A "none" permission hides the module from that member everywhere

A member with none on a module doesn't see it anywhere. There is no personal
hide on top.

- **Status:** agreed, 2026-12-12, in [Grilling: module contract and switching modules on or off](/tasks/0045fe92-cfde-47fd-abb1-c0e552ceff76).

## Context

Each member has edit, view or none per module
([accounts 0011](../../accounts-and-access/decisions/0011-permissions-and-item-ownership.md)).
The module switch acts on the whole instance
([0003](0003-switching-at-run-time.md)).

## Decision

- For a member with **none** on a module, the module behaves as if switched
  off, for that member only: no navigation entry, Today cards, search results
  or notifications. Its links show as "Not available"
  ([0008](0008-links-between-modules.md)), and its routes refuse them.
- `GET /api/v1/modules` returns the member's permission per module
  ([0003](0003-switching-at-run-time.md)), so clients hide it.
- A member can't hide a module they can see from their own navigation or
  Today screen.

## Reasons

- Permissions already express "not for this member"; a locked entry would
  only remind a child of what they can't open.
- A personal hide is a cheap addition later if members ask for it.

## Alternatives rejected

- **A personal hide as well:** a second visibility setting per member,
  nobody has asked for it yet.
- **Showing the module locked in navigation:** clutters the screen with
  entries the member can't use.
