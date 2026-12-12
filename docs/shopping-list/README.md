# Shopping list

The shopping list module: what the family needs to buy, shared between
members and updated live.

- [spec.md](spec.md): what is known about the shopping list.

## Decisions

None yet.

## Research

None yet.

## Links

- [Docs index](../README.md)
- [product](../product/spec.md#features): the feature list.
- [Shopping list scope](../product/decisions/0006-shopping-list-scope.md): product ADR on which features are in now, later and never.
- [familyhub.pl's shopping list](../product/research/familyhub-shopping-list.md): research note on how familyhub.pl does it.
- [Other apps compared](../product/research/other-apps-comparison.md): feature-by-app table of other family-organizer apps and candidate features to adopt.
- [modules](../modules/README.md), [live-updates](../live-updates/README.md).

## Open questions

- Can a list be private to one member, or does every list belong to the family? (Grilling)
- Does an item show who added it, and can it hold a photo? Name, quantity, unit, category and note are [decided](../product/decisions/0006-shopping-list-scope.md). (Grilling)
- How long are cleared items kept as history for suggestions, and what makes an item a favourite? (Grilling)
- How do offline ticks and new items merge with changes made meanwhile? Offline in the shop is [decided](../product/decisions/0011-across-modules.md). (Grilling, with [live-updates](../live-updates/README.md))
- Where does the shopping list depart from the default meaning of edit and delete ([modules 0011](../modules/decisions/0011-edit-and-delete-default.md)), such as who may tick off an item or clear bought ones, and can a list be shared with chosen members? (Grilling)
