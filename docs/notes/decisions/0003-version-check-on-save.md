# 0003: Saving a note checks its version; checklist items save one by one

Two members may edit one shared note at once. A save that started from an
older version of the note is refused, and the member chooses what to keep.
Checklist items save one by one and never clash.

- **Status:** agreed, 2026-12-12, in [Grilling: notes details](/tasks/a54b57d9-c1a8-406d-b2be-f6f3da94dfd3).

## Context

A shared note is changed by every member with edit
([0001](0001-private-by-default.md)). Notes need a connection
([product 0011](../../product/decisions/0011-across-modules.md)). Live updates
are events that make clients refetch, not patch
([live-updates 0001](../../live-updates/decisions/0001-websocket-with-replay.md)),
and the database is one SQLite file
([architecture 0002](../../architecture/decisions/0002-sqlite-database.md)).
Text is Markdown and checklists have sub-items
([product 0007](../../product/decisions/0007-notes-scope.md)).

## Decision

- **Version check on title and text:** a note has a version that grows with
  every save. A save names the version it started from. If the note was saved
  since, the server refuses it.
- **On a refused save** the editor shows the newer title and text, and the
  member either saves their own text over it, or keeps it as a new note of
  their own (private, as every new note).
- **Banner:** an open note shows a banner when another member saves it.
- **Checklist items are rows of their own,** not Markdown. Each item saves on
  its own (text, tick, order, indent) and takes no part in the note's version
  check, so two members ticking items never clash.

> The version check covers the note's title and text. A checklist note's
> items are rows of their own, not Markdown, so each item saves on its own
> (text, tick, order) and doesn't take part in the note's version check.
> (the answerer)

## Reasons

- Nothing is lost silently, and no lock gets stuck on a phone that was
  closed mid-edit.
- A version number fits SQLite and refetching on events; it needs no channel
  beside the live-updates socket.
- Editing one note at once is rare in a family; ticking a shared checklist is
  common, so items stay out of the check.

## Alternatives rejected

- **Last write wins silently:** one member's text disappears without either
  of them knowing.
- **A lock while editing:** a closed tab or phone holds the note until a
  timeout, and others can only read meanwhile.
- **Live merging (a CRDT such as Yjs) with cursors:** a document sync channel
  of its own, binary updates stored per note and a heavier editor, for a rare
  case; it can come later.
