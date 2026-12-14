# 0012: Each module handles a removed member's items

Each module has a member-removed handler. The platform calls every module's
handler in the removal's transaction, and removes the private files after it
commits.

- **Status:** agreed, 2026-12-12, in [Grilling: module contract and switching modules on or off](/tasks/0045fe92-cfde-47fd-abb1-c0e552ceff76).

## Context

A removed member's private items and files are deleted; shared items,
messages with their files, and history stay under the member's display name
marked removed
([accounts 0014](../../accounts-and-access/decisions/0014-leaving-and-removing.md)).
Modules store items differently, and files live on disk
([architecture 0008](../../architecture/decisions/0008-file-storage.md)).

## Decision

- Each module implements a **member-removed handler** in its definition
  ([0001](0001-module-definition.md)).
- The platform calls **every** module's handler, switched off or not, in the
  removal's transaction.
- The handler deletes the member's private items and keeps their shared
  items, messages and history, shown under their display name marked
  **removed**.
- Files on disk can't roll back with the database: the handler collects the
  member's private files in the transaction, and the platform removes them
  through the storage port after it commits.
- Files aren't the only work after the commit: a handler may also answer an
  `afterCommit`, such as its live events, which runs before the files go
  ([0013](0013-module-contract-as-built.md)).

## Reasons

- An explicit handler fits how each module stores its items (chat messages,
  task history, files) better than a column convention.
- Running it on switched-off modules too leaves no private data behind.
- Removing files after the commit never deletes a file whose rows a failed
  removal kept.

## Alternatives rejected

- **The platform deletes private rows by convention columns (owner_id,
  visibility) in every module table:** misses items stored in other shapes,
  and files.
