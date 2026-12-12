# 0006: Shopping list scope

Which features the shopping list has now, later and never: familyhub.pl's
lists, plus three patterns from other apps that save time in the shop.

- **Status:** agreed, 2026-12-12, in [Grilling: product scope](/tasks/d47f6b64-016d-453b-85dc-2bd5eea22390).

## Context

familyhub.pl's shopping lists are in its [research note](../research/familyhub-shopping-list.md);
the candidates from other apps are in the
[comparison](../research/other-apps-comparison.md#shopping-list). How each
feature works is for the [shopping-list](../../shopping-list/README.md) domain.

## Decision

**Now**

- Several named lists, each belonging to the family; pin (per member, adapted:
  familyhub.pl keeps pins per device), archive and restore, delete.
- Quick add of several items at once.
- An item holds a name, quantity, unit, category and note.
- Ticking an item off records who bought it and when; bought items can be
  shown or hidden, and cleared.
- Send a list to chat.
- Categories in shop order, one order per instance that members can edit
  (Bring!, AnyList and others).
- Suggestions from recent and favourite items, built from the instance's own
  history (Bring!, AnyList).
- Shopping mode: bought items drop to the bottom, and new ones stand out (Cozi).
- Works offline in the shop ([0011](0011-across-modules.md)).

**Later**

- Item tiles: an icon per item (Bring!, KitchenOwl).
- A "going shopping" heads-up to the other members (Bring!).
- An activity log of who added or bought what (Bring!).
- A category order per shop.

**Never:** nothing from the research is ruled out.

## Reasons

- familyhub.pl's lists cover what a family needs; the three patterns adopted
  now are cheap and save time in the shop.
- Item tiles need an icon set and an item catalogue in each UI language
  ([0003](0003-ui-languages.md)), so they wait.

## Alternatives rejected

- **Leaner** (shop order, suggestions and shopping mode later): the list is
  used in the shop, where these matter most.
- **Fuller** (tiles and the heads-up now): more work up front, for features that are nice to have.
