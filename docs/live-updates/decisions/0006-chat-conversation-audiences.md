# 0006: A private conversation's events, read positions included, reach only its members

A direct message's or private room's events go to its members only; General
and family rooms go to everyone with view. Joining and leaving send
conversation-shown and conversation-hidden.

- **Status:** agreed, 2026-12-12, in [Grilling: live updates per module, offline sync, push notifications and permissions](/tasks/58b88a5a-0d87-4d04-833f-4a1517304b6c).

## Context

A direct message or private room is never seen by a member outside it
([chat 0001](../../chat/decisions/0001-direct-messages-and-private-rooms.md)).
Members see only the read positions of conversations they see
([chat 0005](../../chat/decisions/0005-seen-by.md)). Live events are filtered
by audience ([0003](0003-permission-filter.md)); read positions and typing
are live ([0002](0002-live-changes-per-module.md)).

## Decision

- **Audience:** a direct message's or private room's events, read positions
  and typing included, have its members as their audience. General and
  family rooms have everyone with view on chat.
- **Joining:** a member added to a private room gets conversation-shown, and
  their screens fetch it.
- **Leaving:** a member who leaves or is removed gets conversation-hidden,
  and their screens drop it.

## Reasons

- "Seen by" is most useful live ("has the child read it yet"), and it follows
  the same audience as the messages.

## Alternatives rejected

- **Read positions not sent live, "Seen by" updating on the next load:** a
  parent waiting for a child to read a message would have to reload.
