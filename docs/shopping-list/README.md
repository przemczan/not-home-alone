# Shopping list

The shopping list module: what the family needs to buy, shared between
members and updated live.

- [spec.md](spec.md): lists and who sees them, items, history and favourites, who may do what, and the list screen.

## Decisions

- [0001-private-lists.md](decisions/0001-private-lists.md): lists are shared unless their owner makes one private.
- [0002-item-fields.md](decisions/0002-item-fields.md): an item shows who added it and holds no photo.
- [0003-history-and-favourites.md](decisions/0003-history-and-favourites.md): one history entry per item name, kept 12 months; favourites starred by hand.
- [0004-ticking-off-and-clearing.md](decisions/0004-ticking-off-and-clearing.md): ticking off needs edit; any member with edit clears bought items.
- [0005-condensed-list-screen.md](decisions/0005-condensed-list-screen.md): an open list shows quick add and the items first; the rest sits in Shopping mode, the ⋯ menu and a Bought group that folds, open by default ([mockup](redesign-mockup.html)). The mobile app has its own layout.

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

- The phone clears bought items with an Undo snackbar
  ([mobile-app 0015](../mobile-app/decisions/0015-sheets-and-dialogs.md)),
  where the web asks in a dialog first. Should the web follow? (Grilling)

How offline changes are queued and merged is in
[live-updates](../live-updates/spec.md#offline-shopping-list).
