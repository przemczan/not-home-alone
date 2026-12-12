# 0001: A new note is private; its owner shares it with the family and back

A new note is private. Its owner may share it with the family, or make it
private again, at any time. Notes aren't shared with chosen members.

- **Status:** agreed, 2026-12-12, in [Grilling: notes details](/tasks/a54b57d9-c1a8-406d-b2be-f6f3da94dfd3).

## Context

Each note is private to its member or shared with the family
([product 0007](../../product/decisions/0007-notes-scope.md)). Private means
only the owner sees it, never a Parent or an admin, and access lists on every
item were rejected
([accounts 0011](../../accounts-and-access/decisions/0011-permissions-and-item-ownership.md)).
familyhub.pl's notes are a private notebook
([research](../../product/research/familyhub-notes.md#sharing-and-who-sees-what));
TimeTree shares memos with the group
([comparison](../../product/research/other-apps-comparison.md#notes)). Shopping
lists are shared by default and stay shared once shared
([shopping-list 0001](../../shopping-list/decisions/0001-private-lists.md)).

## Decision

- **Private by default:** a new note is private to the member who makes it.
- **Sharing:** the owner shares a note with the family by a switch. Every
  member with view on notes then sees it, and every member with edit changes
  it.
- **Back to private:** the owner may make a shared note private again at any
  time. Other members lose sight of it and of its earlier versions.
- **Other members' filing is kept:** when a note goes private, other
  members' own folder, pin and archive for it are kept but hidden, and come
  back if the owner shares it again ([0002](0002-own-folders-pins-and-archive.md)).
- **No sharing with chosen members:** a note is private or shared with the
  family.

> When the note goes private, other members' own folder and pin for it are
> kept but hidden; they come back if the owner shares it again. (the answerer)

## Reasons

- Notes are a personal notebook first; sharing one is a deliberate act, so
  nothing reaches the family by mistake. Lists are the opposite because they
  are the family's.
- A secret shared by mistake, such as a password, must be undoable. Other
  members' edits go private with the note; the owner's say over their own
  note outweighs that, and their filing comes back if it is shared again.
- Choosing members per note is the access list accounts 0011 rejected.

## Alternatives rejected

- **Shared by default, the owner may make it private:** a personal note
  reaches the family whenever the member forgets the switch.
- **No default, picked when making the note:** one more step on every note.
- **A shared note stays shared, as shopping lists:** a secret shared by
  mistake could never be taken back.
- **Private, the family, or chosen members:** a sharing screen on every note.
