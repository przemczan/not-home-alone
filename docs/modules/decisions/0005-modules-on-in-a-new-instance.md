# 0005: Every module is on in a new instance

A new instance starts with all five modules on; an admin switches off what the
family doesn't use.

- **Status:** agreed, 2026-12-12, in [Grilling: module contract and switching modules on or off](/tasks/0045fe92-cfde-47fd-abb1-c0e552ceff76).

## Context

The first admin sets up the instance
([accounts 0005](../../accounts-and-access/decisions/0005-first-admin.md)).
The initial modules are the shopping list, notes, chat, tasks and the calendar
([product spec](../../product/spec.md)).

## Decision

- In a new instance, every module is **on**.
- An admin switches modules off later, in the instance's settings
  ([0004](0004-who-switches.md)).
- A module added by a later release starts on, unless its own ADR says
  otherwise.

## Reasons

- Seeing every module first helps a family find what the app does.
- Setup stays short.

## Alternatives rejected

- **The first admin picks the modules during setup:** another setup step,
  asked before the family has seen any module.
