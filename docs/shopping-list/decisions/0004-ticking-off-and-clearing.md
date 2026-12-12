# 0004: Ticking off needs edit; any member with edit clears bought items

The shopping list keeps the default meaning of edit and delete, with one
departure: any member with edit may clear bought items from a shared list.

- **Status:** agreed, 2026-12-12, in [Grilling: shopping list details](/tasks/0d01de6c-e94e-4e57-b3a0-ec3717d1b8af).

## Context

By default, every change to a shared item needs edit on its module, and
deleting a shared item is for its owner, a Parent or an admin. A module states
where it departs from this
([modules 0011](../../modules/decisions/0011-edit-and-delete-default.md)).
A module has no permissions of its own, only edit, view and none
([modules 0010](../../modules/decisions/0010-permissions-and-role-defaults.md)).
Clearing bought items removes items other members added.

## Decision

- **Default kept:** adding, editing, ticking off and unticking an item;
  making, renaming, archiving and restoring a list; and changing the shared
  category order all need edit. Deleting an item or a list is for its owner,
  a Parent or an admin. Pinning a list is per member and needs only view.
- **Departure, clearing bought items:** any member with edit may clear bought
  items from a shared list, though it removes other members' items. Cleared
  items leave the list for good and stay in the history
  ([0003](0003-history-and-favourites.md)).
- A private list is seen and changed only by its owner
  ([0001](0001-private-lists.md)).

> Record it in the ADR as the module's stated departure from modules 0011,
> with the reason. (the answerer)

> I took every recommendation. They stay within accounts 0011 and modules
> 0010/0011, and they keep the module light on a Pi. The only departure is
> clearing bought items (Q9), so write it as one. (the answerer)

## Reasons

- Clearing is tidying up after the shop, and whoever shopped should be able
  to do it. The items are already bought, and the history keeps their names
  for suggestions.
- Ticking off on edit keeps modules 0010's rule: a member who should tick off
  gets edit.
- Keeping deleting an unbought item on the default means a Child can tick off
  a Parent's items but not delete them.

## Alternatives rejected

- **View is enough to tick off:** a per-module action, which modules 0010
  rejected.
- **Clearing only one's own bought items unless a Parent or an admin:** the
  member who did the shopping can't tidy the list.
- **Any member with edit deletes any item on a shared list:** more than a
  shopping list needs, and against the accounts default.
