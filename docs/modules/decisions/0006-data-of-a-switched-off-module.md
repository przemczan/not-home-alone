# 0006: A switched-off module's data is kept until an admin deletes it

Switching a module off keeps its data, hidden, with no time limit. Deleting it
is a separate, confirmed admin action, open only on a switched-off module.

- **Status:** agreed, 2026-12-12, in [Grilling: module contract and switching modules on or off](/tasks/0045fe92-cfde-47fd-abb1-c0e552ceff76).

## Context

Every module stays loaded and migrated when off
([0003](0003-switching-at-run-time.md)). A family may switch a module off to
try the app without it, and later want it back. Files sit on disk next to the
database ([architecture 0008](../../architecture/decisions/0008-file-storage.md)).

## Decision

- **Switched off:** the module's data and files stay, hidden, with no time
  limit. Backups still hold them.
- **Switched back on:** the module shows its data as it was.
- **Delete the module's data:** an admin may delete a switched-off module's
  data, including its files, as its own action:
  - only on a module that is switched off;
  - after a confirmation;
  - with a recent sign-in, as an admin change
    ([accounts 0008](../../accounts-and-access/decisions/0008-session-lifetimes.md));
  - recorded in the audit log
    ([accounts 0015](../../accounts-and-access/decisions/0015-audit-log.md)).
- The platform runs the module's **delete-data handler**
  ([0001](0001-module-definition.md)), which deletes its rows. Files are
  removed after the transaction commits, as they can't roll back with the
  database.

## Reasons

- Switching off is easy to undo and never loses family data by surprise.
- Deleting family data stays a deliberate, recorded act.

## Alternatives rejected

- **Kept for a set time (such as 90 days), then removed:** a family that
  switches a module back after the limit has lost its data without anyone
  choosing to delete it.
- **Removed at once:** a mistaken click destroys the family's lists, chats
  or tasks.
