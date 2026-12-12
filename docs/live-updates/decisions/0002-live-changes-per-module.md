# 0002: Every change another member can see is live, in all five modules

A change one member makes that another member can see reaches their open
screens live, in every module. Only the shopping history and suggestions, and
a member's own settings on their other devices, wait for the next load.

- **Status:** agreed, 2026-12-12, in [Grilling: live updates per module, offline sync, push notifications and permissions](/tasks/58b88a5a-0d87-4d04-833f-4a1517304b6c).

## Context

Events are thin and clients refetch the affected queries rather than patch
them ([0001](0001-websocket-with-replay.md)), so a live event costs a module
little. Each module declares the event types that reach screens
([modules spec](../../modules/spec.md#the-module-contract)). Notes show a
banner when another member saves an open note
([notes 0003](../../notes/decisions/0003-version-check-on-save.md)), and chat
shows "Seen by" from read positions
([chat 0005](../../chat/decisions/0005-seen-by.md)). 0001 gives every event a
`sequence`; typing below is the one exception.

## Decision

- **Live in every module:** every change another member can see.
  - Shopping list: lists and items.
  - Notes: the notes list, checklist items, and a banner on an open note.
  - Chat: messages, their edits, deletes, reactions and pins, read
    positions, and typing.
  - Tasks: tasks, their status, approval and points.
  - Calendar: events and their comments.
  - Today cards refresh from the same events.
- **On the next load only:** the shopping history and suggestions, and a
  member's own settings on their other devices.
- **Typing is ephemeral:** a typing event has no `sequence`, isn't kept in
  the replay buffer and isn't replayed. It goes through the same audience
  filter as the room's messages ([0003](0003-permission-filter.md)).

> To make the wording clear: in chat, read positions and typing are live too,
> not left out. Typing is an ephemeral event. It has no number, isn't kept in
> the replay buffer and isn't replayed, and it goes through the same audience
> filter as the room's messages. Chat edits, deletes, reactions and pins are
> live too. (the answerer)

## Reasons

- Thin events that clients refetch make live updates cheap, so there is no
  reason to leave a module out.
- The history changes only when something is bought, and nobody watches it
  live; own settings change rarely.
- A typing event is stale within seconds, so replaying it would only mislead.

## Alternatives rejected

- **Live for the shopping list and chat only:** notes, tasks and the calendar
  would show stale screens on a family's shared devices for little saving.
- **Everything live, the history included:** events for a screen nobody
  watches.
