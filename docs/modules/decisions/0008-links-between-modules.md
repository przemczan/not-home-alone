# 0008: Links are resolved by the target module and outlive its switch

A link to another module's item stays stored. The target module resolves it,
and it shows as a plain label when the module is off or the member can't see
the item.

- **Status:** Amended by [0017](0017-links-as-built.md), 2026-12-16: one
  link target per module, and the switch checked before the permission.
  Agreed 2026-12-12, in [Grilling: module contract and switching modules on or off](/tasks/0045fe92-cfde-47fd-abb1-c0e552ceff76).

## Context

Links between modules are decided
([product 0014](../../product/decisions/0014-module-contract-needs.md)), and
items are private or shared
([accounts 0011](../../accounts-and-access/decisions/0011-permissions-and-item-ownership.md)).
A module may be switched off ([0003](0003-switching-at-run-time.md)) and back
on, with its data kept ([0006](0006-data-of-a-switched-off-module.md)).

## Decision

- **Stored:** a link holds the target module's key and the item's id. It
  stays stored whatever happens to the module.
- **Resolved by the target:** each module declares **link targets** in its
  definition ([0001](0001-module-definition.md)). Given a member and an item,
  a link target checks the member's module permission and the item's private
  or shared state, and answers the item's title and address, or nothing.
- **Shown:**
  - target module off: a plain label, such as "Calendar is switched off",
    that can't be opened;
  - item gone, private to someone else, or the member has none on the module:
    a plain label "Not available" that can't be opened;
  - otherwise a link that opens the item.
- **Making links:** actions that would make a link into a switched-off module
  are hidden ([0007](0007-no-module-dependencies.md)).

## Reasons

- Nothing breaks or disappears for good: switched back on, every link works
  again.
- The module that owns an item decides who sees it, so no private item leaks
  through a link.

## Alternatives rejected

- **Deleting links into a switched-off module:** switching it back on doesn't
  bring them back.
- **Links that look normal and fail only when opened:** a member is sent to a
  screen that refuses them.
