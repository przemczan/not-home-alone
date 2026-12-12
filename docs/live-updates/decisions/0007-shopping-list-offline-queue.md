# 0007: The shopping list queues offline changes in an outbox on the device

A service worker caches the app and IndexedDB keeps the member's lists. Adds,
ticks and item edits made offline wait in an outbox and are sent in order on
reconnect. The member's offline data is cleared when they sign out.

- **Status:** agreed, 2026-12-12, in [Grilling: live updates per module, offline sync, push notifications and permissions](/tasks/58b88a5a-0d87-4d04-833f-4a1517304b6c).

## Context

The shopping list works offline: it shows its last state, and ticks and new
items sync when the signal returns; the other modules need a connection
([product 0011](../../product/decisions/0011-across-modules.md)). The web app
is an installable PWA. Background Sync isn't available in Safari. Family
devices are often shared ([accounts 0007](../../accounts-and-access/decisions/0007-shared-devices.md)).

## Decision

- **App:** a service worker caches the web app, so it opens without a signal.
- **Offline copy:** the lists a member opened, and their pinned lists, are
  kept in IndexedDB.
- **Outbox:** offline, these changes go into an outbox in IndexedDB, each
  with an id made on the device:
  - adding an item;
  - ticking or unticking an item;
  - editing an item's fields.
- **Online only:** deleting an item, clearing bought items, and every change
  to a list itself.
- **Sending:** on reconnect the outbox is sent in order through the normal
  API routes, which ignore an id they already applied. Then the lists are
  refetched. How the server merges them is in
  [0008](0008-shopping-list-offline-merge.md).
- **Per member:** the offline copy and the outbox belong to the signed-in
  member. Signing out clears both.

> The offline copy and the outbox belong to the signed-in member. Signing out
> clears both, because family devices are often shared. (the answerer)

## Reasons

- It covers the shop: adding and ticking, as product 0011 says.
- The id made on the device makes a resend after a dropped answer safe.
- Destructive actions offline would be the hardest to merge, and are rare in
  the shop.
- The normal routes keep one set of permission checks.

## Alternatives rejected

- **Every shopping list action offline, deleting and clearing included:**
  the hardest conflicts for the least use.
- **Background Sync only, no outbox of our own:** not in Safari, so it can
  only be an extra.
