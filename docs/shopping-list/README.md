# Shopping list

The shopping list module: what the family needs to buy, shared between
members and updated live.

- [spec.md](spec.md): lists and who sees them, items, history and favourites, and who may do what.

## Decisions

- [0001-private-lists.md](decisions/0001-private-lists.md): lists are shared unless their owner makes one private.
- [0002-item-fields.md](decisions/0002-item-fields.md): an item shows who added it and holds no photo.
- [0003-history-and-favourites.md](decisions/0003-history-and-favourites.md): one history entry per item name, kept 12 months; favourites starred by hand.
- [0004-ticking-off-and-clearing.md](decisions/0004-ticking-off-and-clearing.md): ticking off needs edit; any member with edit clears bought items.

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

- How do offline ticks and new items merge with changes made meanwhile? Offline in the shop is [decided](../product/decisions/0011-across-modules.md); the [live-updates](../live-updates/README.md#open-questions) Grilling answers it. (Grilling)
