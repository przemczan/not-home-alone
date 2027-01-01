# Shopping list spec

The shopping list is a module for the things the family needs to buy: who
owns and sees a list, what an item holds, history and favourites, and who
ticks off and clears. Open questions are in the [README](README.md#open-questions).

## The module

- It is one of the five initial modules, and can be switched off for the
  whole instance ([modules](../modules/spec.md)).
- Members share it, each with their own account
  ([accounts-and-access](../accounts-and-access/spec.md)).
- It updates live: a change one member makes shows at once on the others'
  screens; the history and suggestions show on the next load. A private
  list's events reach only its owner
  ([live-updates](../live-updates/spec.md#what-is-live-in-each-module)).
- It works offline in the shop
  ([product 0011](../product/decisions/0011-across-modules.md)): adding,
  ticking, unticking and editing items wait in an outbox on the device and
  merge field by field on reconnect; deleting, clearing and list changes need
  a connection. The rules are in
  [live-updates](../live-updates/spec.md#offline-shopping-list)
  ([0007](../live-updates/decisions/0007-shopping-list-offline-queue.md),
  [0008](../live-updates/decisions/0008-shopping-list-offline-merge.md)).
- familyhub.pl's shopping list is the model; which features are in now and
  later is in [product 0006](../product/decisions/0006-shopping-list-scope.md).

## Lists

- Every list has an owner, the member who made it. A list is **shared** by
  default: every member with view on the shopping list sees it
  ([0001](decisions/0001-private-lists.md)).
- The owner may make a list **private**: only they see it, never a Parent or
  an admin ([accounts 0011](../accounts-and-access/decisions/0011-permissions-and-item-ownership.md)).
  Its items are private with it.
- The owner may share a private list later; a shared list stays shared.
- Lists aren't shared with chosen members.
- A private list shows only for its owner everywhere: Today, search and
  notifications.
- **Links from other modules** reach a list the member sees, archived ones
  too, show its name and open `/shopping-list/<id>`
  ([modules 0017](../modules/decisions/0017-links-as-built.md)).
- **Send to chat:** a list's options hold "Send to chat". It posts a link to the list in a conversation the member picks
  ([chat](../chat/spec.md#send-to-chat)). It is hidden on a private list,
  while chat is switched off, and for a member without edit on chat. It needs
  a connection.
- When a member is removed, their private lists go and their shared lists
  stay, under their name marked removed
  ([modules 0012](../modules/decisions/0012-removed-member-handler.md)).
- A list carries its counts: `openItemCount`, the items not bought yet, and
  `boughtItemCount`, the items bought and not yet cleared.

## Items

- An item holds a name, quantity, unit, category and note
  ([product 0006](../product/decisions/0006-shopping-list-scope.md)), and
  **who added it**: the item shows their avatar or member colour, its details
  their name ([0002](decisions/0002-item-fields.md)).
- Ticking it off records who bought it and when.
- Items hold no photos now; a photo is Later.

## History and favourites

- **History** ([0003](decisions/0003-history-and-favourites.md)): one entry
  per item name per family, matched trimmed and case-insensitive. It holds the
  category, unit, last quantity, times bought and when last bought.
- Ticking an item off on a shared list adds to its entry. Private lists never
  add to the history, but get suggestions from it.
- An entry not bought for 12 months is dropped. A member with edit may remove
  an entry.
- **Favourites:** starred by hand, one set for the whole family. Frequent buys
  are ranked by the history, not starred automatically.
- Suggestions come from favourites and the history.

## Who may do what

**Role defaults** ([accounts 0017](../accounts-and-access/decisions/0017-role-defaults-per-module.md)): a Parent and a Child both start with edit; an admin changes them per member, and a Parent a Child's.

The default meaning of edit and delete applies
([modules 0011](../modules/decisions/0011-edit-and-delete-default.md)), with
one departure ([0004](decisions/0004-ticking-off-and-clearing.md)):

| Action | Needs |
|---|---|
| See shared lists and their items | view |
| Pin or unpin a list (per member) | view |
| Send a list to chat (also needs edit on chat) | view |
| Make, rename, archive or restore a list | edit |
| Add, edit, tick off or untick an item | edit |
| Star or unstar a favourite; remove a history entry | edit |
| Change the shared category order | edit |
| **Clear bought items from a shared list** (departure) | edit |
| Delete an item or a list | its owner, a Parent or an admin |

- **Departure:** clearing removes the bought items from the list, including
  other members' items, which the delete default would keep to their owner, a
  Parent or an admin. Cleared items leave the list for good and stay in the
  history.
- **What a clear removes:** only the bought items the member saw when they
  cleared: the web's dialog and the phone's tap send those items' ids. An
  item ticked off after that, by them or another member, stays on the list.
  An app released before the ids were sent clears every item bought when its
  clear arrives, as before; the route keeps taking a clear with no ids.
- A private list is seen and changed only by its owner.
- The shopping list doesn't share lists with chosen members.

## The list screen

This section and the next are the web's. The mobile app has its own screens,
in [On the phone](#on-the-phone).

An open list shows one line of quick add and then the items; the rest sits
behind two header controls or in the Bought group
([0005](decisions/0005-condensed-list-screen.md),
[mockup](redesign-mockup.html)).

- **Header:** the list's name and one caption, "N items to buy · Made by …",
  with "View only" for a member without edit. Two controls follow: the
  **Shopping mode** toggle and the **⋯ list menu**.
- **The ⋯ menu** holds Rename the list, Add several items and Select items, Pin, Send to
  chat and Share with the family, Category order and History and favourites,
  then Archive or Restore and Delete the list. Each shows only to a member
  who may use it (see [Who may do what](#who-may-do-what)).
- **Quick add** is one row: the name field with its suggestions, a button
  that unfolds the other fields, and Add.
- **Bought** items fold into one group at the end, with their count, open
  by default, so an item just ticked stays in sight to be unticked. Open, it
  shows them and, for a member with edit, Clear bought items at its foot. The
  device remembers once the member closes it; this is the show-bought choice.
- **Selecting items** starts from the ⋯ menu, with a connection and at least one
  item the member may delete. Quick add then goes, a bar stuck to the foot of
  the page has the count, Select all, Cancel and Delete, and a checkbox on each
  item picks it instead of ticking it off. Bought items show too, whatever the
  show-bought choice. Items the member may not delete can't be picked. Delete
  asks once for all of them.
- **Notices** take one line each, in this order: offline, dropped changes
  (dismissible) and archived. The archived notice carries Restore for a
  member who may restore the list.
- An archived list, or one the member may only view, has no quick add and no
  Clear bought items, and its items can't be ticked.

## The lists screen

- Each list's row leads to the list. A member who may delete the list (see
  [Who may do what](#who-may-do-what)) also finds a **⋯ menu** on the row with
  Delete the list, which asks first in the same dialog as the list's own ⋯
  menu.

## On the phone

The mobile app follows the same rules and permissions on its own screens. They
are built to the [UI guidelines](../mobile-app/ui-guidelines.md) and drawn in
the [new design](../mobile-app/design/new-design.html).

- **Lists:** pinned lists, then the others, each with a ring that says how many
  items are left to buy. The dock's field finds a list or makes the one typed,
  and the plus opens a new list's name and who sees it. Holding a list opens its
  options. The archived lists are a filter on this screen, set in the dock's
  options.
- **One list:** the items to buy under their categories in the family's order,
  then Bought, folded at first; the phone remembers it open. A ticked item goes
  to Bought at once, and back to its category when unticked. A category never
  folds, so every item to buy is in sight; a long Bought, once open, shows five
  rows and how many more. The dock's field finds an item or adds the one typed,
  and the plus opens the full form. An item found on the list shows before
  "Add …".
- **Next step:** with more than 20 items to buy in several categories, "Jump to
  a category" floats above the dock.
- **An item** opens from the dock, ready to change, with Save on the wide button.
  Its favourite and Delete are at the end, and also in the options that holding
  its row opens.
- **A list's options** hold Rename, Pin and History as tiles, then Share with
  the family, Send to chat, Category order, Select items, Clear bought items
  while something is bought, Archive and Delete the list. An
  archived list has Restore on the wide button.
- **Shopping mode** is on the web only.
- **History and favourites:** a tap on an entry opens which list to add it to,
  favourite, and Remove from the history.
- **Category order:** drag a category by its handle, or tap it for Move up, Move
  down, First and Last.
- **Clearing** asks first, as on the web. It clears only the items that were
  bought when the question opened, so one ticked off meanwhile stays.
- **Selecting items**, with a connection, follows
  [0036](../mobile-app/decisions/0036-picking-rows-to-delete.md): a tap picks an
  item to buy or a bought one, Select all picks every item the member may
  delete, and Delete asks once, then offers Undo.
- **Offline**, the pinned lists and those opened before show from the phone's
  copy. Adding, ticking, unticking and editing items wait in an outbox. The
  status line says how many changes are to be sent, and their items say "Waiting
  to be sent". What needs a connection isn't offered, and the options say why. On
  reconnect the outbox is sent in order, and the changes the server couldn't
  apply are named in the list's first row until dismissed
  ([live-updates](../live-updates/spec.md#offline-shopping-list)).

## Today card

The card `to-buy` on the Today screen ([modules](../modules/spec.md#today-cards)):

- Lists that are not archived and have open items, pinned lists first, at most
  3, then "N more lists".
- Each row says "N items on <list>" with the names of the first items. The
  names come from the list's own query, outbox included, so they match the
  list.
- **Reads:** only `listShoppingLists` and `getShoppingList`.
- Kept current by the shopping list's `liveQueries`. It has loading, empty and
  error states, in English and Polish.
- **In the mobile app** Today has no shopping rows. Its status line says when
  changes are being sent or wait to be sent, and its dock adds an item.

## Later

- A photo on an item ([0002](decisions/0002-item-fields.md)).
- Item tiles, the "going shopping" heads-up, an activity log and a category
  order per shop ([product 0006](../product/decisions/0006-shopping-list-scope.md)).
