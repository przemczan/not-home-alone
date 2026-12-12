# 0011: A default meaning of edit and delete, which a module may depart from

Every change to a shared item needs edit, and deleting it follows the
accounts rule. A module states in its spec where it departs from this and
whether it shares with chosen members.

- **Status:** agreed, 2026-12-12, in [Grilling: module contract and switching modules on or off](/tasks/0045fe92-cfde-47fd-abb1-c0e552ceff76).

## Context

What edit and delete mean for one module's items, such as ticking off a
bought item, and sharing with chosen members, are each module's to decide
([accounts 0011](../../accounts-and-access/decisions/0011-permissions-and-item-ownership.md)).

## Decision

- **Default for every module:**
  - every change to a shared item needs **edit** on its module;
  - deleting a shared item follows accounts 0011: only its owner, a Parent or
    an admin.
- **Departures:** a module states in its spec where it departs from the
  default, such as ticking off a bought item, or removing items when a list
  is cleared, and whether an item can be shared with chosen members.
- Each module settles its departures in its own Grilling; each feature
  README has that question.

## Reasons

- One default keeps the modules consistent.
- The details depend on each feature, so its own Grilling decides them.

## Alternatives rejected

- **Fixing every module's meanings here:** decides feature details before
  each feature's own Grilling.
