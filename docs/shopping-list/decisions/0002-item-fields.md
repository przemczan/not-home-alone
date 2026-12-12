# 0002: An item shows who added it and holds no photo

An item shows who added it: their avatar or member colour on the item, and
their name in its details. Items hold no photos now.

- **Status:** agreed, 2026-12-12, in [Grilling: shopping list details](/tasks/0d01de6c-e94e-4e57-b3a0-ec3717d1b8af).

## Context

An item holds a name, quantity, unit, category and note, and ticking it off
records who bought it and when
([product 0006](../../product/decisions/0006-shopping-list-scope.md)).
familyhub.pl stores who added an item but doesn't show it, and has no photos
([data fields](../../product/research/familyhub-shopping-list.md#data-fields),
[not seen](../../product/research/familyhub-shopping-list.md#not-seen)).
Files are stored on disk through a storage port and uploaded over tus
([architecture 0008](../../architecture/decisions/0008-file-storage.md)). The
list works offline in the shop
([product 0011](../../product/decisions/0011-across-modules.md)).

## Decision

- **Added by:** every item records the member who added it. The item shows
  their avatar or member colour
  ([accounts 0013](../../accounts-and-access/decisions/0013-profile-and-avatar.md)),
  and its details show their name.
- **Photos:** none now. A photo on an item is listed as Later.

## Reasons

- Seeing who added an item answers "who wanted this?" at a glance in the
  shop, and the field is stored anyway.
- The note already covers "which brand". Photos would add uploads to the
  offline queue and storage growth, for little gain; they can come with item
  tiles.

## Alternatives rejected

- **Who added it only in the item's details:** hides it where it helps most.
- **Stored but not shown, as familyhub.pl:** the same data, with no use.
- **One photo per item now:** an upload that needs a connection, in a module
  built to work offline.
- **Several photos per item:** more of the same cost.
