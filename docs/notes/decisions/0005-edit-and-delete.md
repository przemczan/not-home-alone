# 0005: Notes' departures from the default edit and delete

Only a note's owner shares it or makes it private again; filing, pinning and
archiving are each member's own and need view. Everything else follows the
default.

- **Status:** agreed, 2026-12-12, in [Grilling: notes details](/tasks/a54b57d9-c1a8-406d-b2be-f6f3da94dfd3).

## Context

By default every change to a shared item needs edit, and deleting it is for
its owner, a Parent or an admin; a module states where it departs from this
([modules 0011](../../modules/decisions/0011-edit-and-delete-default.md)).
Notes are shared by their owner and filed by each member for themselves
([0001](0001-private-by-default.md), [0002](0002-own-folders-pins-and-archive.md)).

## Decision

**Departures**

- **Sharing a note, or making it private again:** its owner only.
- **Filing, pinning and archiving** a shared note, and one's own folders:
  each member for themselves, with view.

**Default kept**

- Changing a shared note's title, text, colour or checklist items, ticking an
  item, and restoring a version need edit.
- Deleting a note is for its owner, a Parent or an admin. It is final and
  deletes the note's history ([0004](0004-version-history.md)).
- A private note is seen and changed only by its owner
  ([accounts 0011](../../accounts-and-access/decisions/0011-permissions-and-item-ownership.md)).

> Agreed with the recommendations, apart from archive in question 7: in notes
> it's per member, to match per-member folders and pins. (the answerer)

## Reasons

- Only the owner decides who sees their note.
- Filing, pinning and archiving change only the member's own notebook, so
  edit on the module isn't needed.
- Keeping the rest at the default departs from the other modules as little as
  possible.

## Alternatives rejected

- **Archive for everyone, needing edit:** one member could hide a family memo
  from all the others ([0002](0002-own-folders-pins-and-archive.md)).
- **Any member with edit makes a shared note private:** a member could hide
  another member's note from the rest of the family.
