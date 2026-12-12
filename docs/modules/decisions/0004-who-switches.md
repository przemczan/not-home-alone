# 0004: Only admins switch a module, with a recent sign-in

Only an admin switches a module on or off. The switch needs a recent sign-in
and is recorded in the audit log.

- **Status:** agreed, 2026-12-12, in [Grilling: module contract and switching modules on or off](/tasks/0045fe92-cfde-47fd-abb1-c0e552ceff76).

## Context

Admins own the instance's settings, and admin changes need a sign-in within
the last 10 minutes
([accounts 0008](../../accounts-and-access/decisions/0008-session-lifetimes.md)).
The audit log records module switches
([accounts 0015](../../accounts-and-access/decisions/0015-audit-log.md)).

## Decision

- Only an **admin** switches a module on or off.
- The switch is an admin change, so it needs a **recent sign-in**.
- Each switch is recorded in the **audit log**.

## Reasons

- A switch changes the app for the whole family, like the other instance
  settings that admins own.
- Same rules as every other admin change; nothing new to learn.

## Alternatives rejected

- **Any Parent:** one member could hide a feature the rest of the family
  uses, outside the admins' control of the instance.
