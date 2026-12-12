# 0004: The last 20 versions of each note, restored by whoever may edit it

Each note keeps its last 20 versions. Its owner restores a private note's
version, any member with edit a shared note's, and restoring adds a version.

- **Status:** agreed, 2026-12-12, in [Grilling: notes details](/tasks/a54b57d9-c1a8-406d-b2be-f6f3da94dfd3).

## Context

A save that started from an older version can be saved over the newer one
([0003](0003-version-check-on-save.md)), and every member with edit changes a
shared note ([0001](0001-private-by-default.md)). familyhub.pl keeps no
versions ([research](../../product/research/familyhub-notes.md#data-fields)).
The database is one SQLite file on a small server
([architecture 0002](../../architecture/decisions/0002-sqlite-database.md)).

## Decision

- **A version** is a snapshot of the whole note: title, text and checklist
  items, with who saved it and when.
- **Only content changes make a version.** Ticking or unticking a checklist
  item doesn't, nor do folder, pin, archive or colour.
- **Saves by the same member within 10 minutes** count as one version.
- **The last 20 versions** of each note are kept; older ones are dropped.
- **Restoring:** the owner on a private note, any member with edit on a
  shared one. Restoring adds a new version, so the version it replaced stays
  in the history.
- **Who sees the history:** whoever sees the note. A note made private takes
  its history with it, other members' versions included.
- **Deleting a note** deletes its history.

> A version is a snapshot of the whole note: title, text and checklist items.
> Ticking or unticking an item doesn't make a version; only content changes
> do. (the answerer)

## Reasons

- Text saved over another member's, or a wrong restore, can be got back.
- A fixed count keeps the history small in SQLite; the 10-minute window keeps
  a member's repeated saves from filling it.
- Ticks change often and are no content worth restoring.

## Alternatives rejected

- **No history:** a save over another member's text, which the version check
  allows on purpose, would be final.
- **Every version for 30 days:** unbounded on a busy note, and a note left
  alone loses its whole history.
- **Every version for ever:** grows without limit on a small server.
