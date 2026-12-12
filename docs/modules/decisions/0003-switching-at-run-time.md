# 0003: A module is switched at run time, without a restart

Every module is always loaded and migrated. A switched-off module hides
everywhere and its routes refuse with their own problem type. Clients learn
which modules are on from one call and a live event.

- **Status:** agreed, 2026-12-12, in [Grilling: module contract and switching modules on or off](/tasks/0045fe92-cfde-47fd-abb1-c0e552ceff76).

## Context

Neither the-office nor not-unreachable has a module switch. A switch read at
start needs a restart and breaks modules that call the switched-off one; one
read at run time needs a check at each edge
([research](../../architecture/research/the-office-code-architecture.md#switching-modules-on-or-off)).

## Decision

- **Always loaded:** every module is loaded and its migrations run, on or off.
- **When a module is off:**
  - its routes answer 404 `application/problem+json` with a dedicated
    problem type, `module-switched-off`, so web and mobile clients can tell
    it from a missing item;
  - its navigation entry, Today cards, search results and notifications
    disappear;
  - its live update events aren't sent;
  - its scheduled reminders are skipped and aren't caught up when it comes
    back on.
- **Clients:** `GET /api/v1/modules` returns each module with whether it is on
  and the calling member's permission on it, so the web app and the mobile app
  build their navigation from one call. A live event tells open clients when a
  module is switched, and they refetch it.
- The switch takes effect at once; no restart.

## Reasons

- An admin switches in the app and sees the result at once.
- With every module loaded, calls and events between modules keep working,
  and migrations never depend on the switch.
- The module definition ([0001](0001-module-definition.md)) names every edge
  the platform must gate.

## Alternatives rejected

- **Not loading a switched-off module, at start:** every switch needs a
  restart, which drops every live update stream
  ([live-updates 0001](../../live-updates/decisions/0001-websocket-with-replay.md)),
  and a module calling the missing one breaks.
