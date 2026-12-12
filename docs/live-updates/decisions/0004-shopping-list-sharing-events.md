# 0004: A private shopping list's events reach its owner; sharing it sends list-shown

A private list's events have its owner as their audience. When the owner
shares it, every member with view gets list-shown, refetches, and keeps it
offline from then on.

- **Status:** agreed, 2026-12-12, in [Grilling: live updates per module, offline sync, push notifications and permissions](/tasks/58b88a5a-0d87-4d04-833f-4a1517304b6c).

## Context

A list is shared by default; its owner may make it private, and share it
again later; a shared list stays shared
([shopping-list 0001](../../shopping-list/decisions/0001-private-lists.md)).
Live events are filtered by audience ([0003](0003-permission-filter.md)), and
the shopping list keeps an offline copy
([0007](0007-shopping-list-offline-queue.md)).

## Decision

- A private list's events, and its items' events, have the list's owner as
  their audience.
- A shared list's events have everyone with view on the shopping list.
- When the owner shares a private list, every member with view gets
  list-shown. Their screens refetch, and their offline copies take the list
  from then on.

## Reasons

- It is the same filter every module uses, with no special case.

## Alternatives rejected

- **Others see a newly shared list on their next load:** a list shared before
  a shop trip would be missing from the phone in the shop.
