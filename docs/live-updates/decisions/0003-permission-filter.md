# 0003: Live events are filtered on the server per member, by audience

Each event names its module and an audience. The server sends it, and
replays it, only to members who may see it now, and tells members when they
gain or lose sight of an item.

- **Status:** agreed, 2026-12-12, in [Grilling: live updates per module, offline sync, push notifications and permissions](/tasks/58b88a5a-0d87-4d04-833f-4a1517304b6c).

## Context

Shopping lists, tasks and events may be private to their owner, never seen by
a Parent or an admin
([accounts 0011](../../accounts-and-access/decisions/0011-permissions-and-item-ownership.md)).
Notes are private by default ([notes 0001](../../notes/decisions/0001-private-by-default.md)),
and chat has direct messages and private rooms
([chat 0001](../../chat/decisions/0001-direct-messages-and-private-rooms.md)).
A switched-off module sends no events
([modules 0003](../../modules/decisions/0003-switching-at-run-time.md)), and
permission none hides a module
([modules 0009](../../modules/decisions/0009-none-hides-the-module.md)).
Events carry ids only ([0001](0001-websocket-with-replay.md)), but even ids
tell that a private item exists and when it changes.

## Decision

- **Audience:** every event names its module and an audience: either
  everyone with view on the module, or a list of members (the owner of a
  private item, a conversation's members). The module sets the audience when
  it publishes the event.
- **Filter:** at sending and at replay, a member gets an event only if the
  module is on, their permission on it is at least view, and they are in the
  audience.
- **At replay the filter uses now:** the member's permission and the
  module's state at replay time, not when the event was made. Switching a
  module off, or a permission dropping to none, stops its events at once.
- **Gaining or losing sight:** when a member gains or loses sight of an item,
  they get an item-shown or item-hidden event, named by the module (such as
  the shopping list's list-shown or chat's conversation-hidden). The client
  refetches, or drops the item from its screens and its offline copy.
- **Permission changes:** a change of a member's permission on a module sends
  them permissions-changed, and the client refetches that module.
- Each module's audiences are in the [spec](../spec.md#who-gets-an-event).

> At replay, the filter uses the member's permission and the module's state
> now, not as they were when the event was made. A module switched off
> (modules 0003), or a permission of none (modules 0009), stops its events at
> once. (the answerer)

## Reasons

- One filter in one place keeps each module's view rules as the only source,
  and no private item leaks, not even its id.
- A shown or hidden event makes a change of sharing look the same as any
  other change to the client: refetch or drop.

## Alternatives rejected

- **Every event to every member, ids only, the API refusing the rest:** leaks
  that a private item exists and when it changes.
- **Subscriptions per item (rooms per list, note or conversation):** many
  subscriptions per client, and the same view checks anyway.
