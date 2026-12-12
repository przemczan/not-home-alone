# 0003: One history entry per item name, kept 12 months; favourites starred by hand

Suggestions come from one history entry per item name per family, dropped
after 12 months without a buy. Private lists never add to it. Favourites are
starred by hand and shared by the family.

- **Status:** agreed, 2026-12-12, in [Grilling: shopping list details](/tasks/0d01de6c-e94e-4e57-b3a0-ec3717d1b8af).

## Context

Suggestions come from recent and favourite items, built from the instance's
own history, as in Bring! and AnyList
([product 0006](../../product/decisions/0006-shopping-list-scope.md)).
familyhub.pl has no suggestions, and "Clear purchased" deletes items for good
([research](../../product/research/familyhub-shopping-list.md#main-flows)).
Private lists are seen only by their owner ([0001](0001-private-lists.md)).

## Decision

- **History entry:** one per item name per family, holding the category, unit,
  last quantity, times bought and when last bought. Names match trimmed and
  case-insensitive, so "Milk" and "milk " are one entry.
- **When it grows:** ticking an item off on a shared list adds to its entry.
- **How long:** an entry not bought for 12 months is dropped.
- **Removing a suggestion:** a member with edit on the shopping list may
  remove an entry.
- **Private lists:** their items never enter the family history. A private
  list still gets suggestions from it.
- **Favourites:** starred by hand and shared by the whole family. Starring and
  unstarring needs edit, like any other shared change. Frequent buys are
  ranked by the history, not starred automatically.

> Match history entries by the item name trimmed and case-insensitive, so
> 'Milk' and 'milk ' are one entry. (the answerer)

> A private list still gets suggestions from the family history; it just
> never adds to it. (the answerer)

> Starring and unstarring needs edit on the shopping list, like any other
> shared change. (the answerer)

## Reasons

- A summary per name stays small and holds all a suggestion needs; 12 months
  covers seasonal buys, while one-off items fade out.
- A private list's items in the family's suggestions would reveal them to
  other members.
- Suggestions come from the instance's history, so one family-wide set of
  favourites fits; ranking already brings frequent buys up.

## Alternatives rejected

- **Every cleared item kept whole for 90 days:** more rows, and misses
  seasonal buys.
- **History kept until an admin clears it:** grows with no bound, full of
  one-off items.
- **A private list's names added to the history:** leaks the private list.
- **Favourites per member:** a second set beside the family's history.
- **Favourites made automatically from frequent buys, alone or alongside
  stars:** ranking already does it, and a member can't tell why an item
  became a favourite.
