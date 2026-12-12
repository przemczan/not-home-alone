# 0014: What the module contract must hold

What the product needs a module to be able to bring, so the initial five and
the later modules ([0012](0012-later-modules.md)) fit without a rewrite. The
[modules](../../modules/README.md) domain designs the contract itself.

- **Status:** agreed, 2026-12-12, in [Grilling: product scope](/tasks/d47f6b64-016d-453b-85dc-2bd5eea22390).

## Context

The module scope decisions (0006 to 0011) use links between modules (send to
chat, tasks on the calendar), cards on the Today screen and notifications; the
later modules add more, such as a meal plan filling the shopping list.

## Decision

A module can bring:

1. Its own screens and an entry in the navigation.
2. Its own data, keyed by family ([0001](0001-one-family-per-instance.md)),
   with permissions per module ([0013](0013-accounts-modules-platform-candidates.md)).
3. Notifications, and the member's settings for them.
4. Cards on the Today screen ([0011](0011-across-modules.md)).
5. Links to other modules' items: send to chat, tasks on the calendar, a meal
   plan filling the shopping list.
6. Its own settings, and switches for its parts.
7. Results in a search across modules.

## Reasons

- Every feature decided now, and the modules planned for later, need the
  first six.
- A search across modules was chosen too: it is cheaper to plan for in the
  contract than to add to every module later.

## Alternatives rejected

- **Leaving search out of the contract:** no researched app has a search across
  modules, but adding it later would touch every module.
