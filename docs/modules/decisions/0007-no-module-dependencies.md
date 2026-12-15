# 0007: No module requires another

Every module works on its own. A part that needs another module is hidden
while that module is off.

- **Status:** Superseded by [0016](0016-required-modules.md), 2026-12-15. Agreed
  2026-12-12, in [Grilling: module contract and switching modules on or off](/tasks/0045fe92-cfde-47fd-abb1-c0e552ceff76).

## Context

Modules link to each other: send to chat, tasks on the calendar, and later a
meal plan filling the shopping list
([product 0014](../../product/decisions/0014-module-contract-needs.md)).
Modules talk through application services or domain events
([architecture 0004](../../architecture/decisions/0004-module-layers.md)).

## Decision

- A module declares **no required modules**; each works alone.
- A part of a module that needs another module, such as "send to chat" or a
  meal plan filling the shopping list, is **hidden** while that module is off,
  and shows again when it is switched on.
- Switching any module off or on is never refused because of another module.

## Reasons

- No switch-order rules to explain to a family.
- Fits the loose coupling of architecture 0004, where modules mostly react to
  each other's events.

## Alternatives rejected

- **Required modules; switching one off is refused while a module needing it
  is on:** an admin has to work out the order of switches.
- **Required modules; switching one off also switches off the modules that
  need it:** one switch silently hides features the family still uses.
