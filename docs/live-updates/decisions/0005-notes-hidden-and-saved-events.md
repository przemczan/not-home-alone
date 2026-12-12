# 0005: A note made private leaves others' screens; a save event names who saved

Making a shared note private sends item-hidden to every other member. The
event behind the "saved by another member" banner carries the note id, the
new version and who saved, never the text.

- **Status:** agreed, 2026-12-12, in [Grilling: live updates per module, offline sync, push notifications and permissions](/tasks/58b88a5a-0d87-4d04-833f-4a1517304b6c).

## Context

The owner may make a shared note private again at any time, and other members
lose sight of it ([notes 0001](../../notes/decisions/0001-private-by-default.md)).
An open note shows a banner when another member saves it, and a save names
the version it started from
([notes 0003](../../notes/decisions/0003-version-check-on-save.md)). Events
carry ids, not content ([0001](0001-websocket-with-replay.md)), and are
filtered by audience ([0003](0003-permission-filter.md)).

## Decision

- **Made private again:** every other member gets item-hidden for the note.
  Their screens close it with "This note is no longer shared".
- **Saved:** the event carries the note id, the new version and the member
  who saved, never the title or text. The banner reads "Saved by Anna"; the
  text is fetched on demand.

## Reasons

- Naming who saved is useful in a family and costs one id.
- Keeping text out of the socket holds to thin events, and to the filter
  being the only gate.

## Alternatives rejected

- **The save event carries the note id only:** the banner could only say
  "Saved by another member".
