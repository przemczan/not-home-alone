# 0002: Each member files notes in their own folders, pins and archive

Folders are each member's own. Every member files, pins and archives a shared
note for themselves, so one member's filing never changes another's notebook.

- **Status:** agreed, 2026-12-12, in [Grilling: notes details](/tasks/a54b57d9-c1a8-406d-b2be-f6f3da94dfd3).

## Context

Notes have folders with a colour, and pin, archive and a colour per note
([product 0007](../../product/decisions/0007-notes-scope.md)). On familyhub.pl
folders belong to a member, as notes do
([research](../../product/research/familyhub-notes.md#data-fields)). Once notes
can be shared ([0001](0001-private-by-default.md)), a shared note needs a
place in each member's notebook. On the shopping list, pinning is per member
but archiving a list ends it for the family
([shopping-list spec](../../shopping-list/spec.md#who-may-do-what)).

## Decision

- **Own folders:** every folder belongs to one member and only they see it.
  Folders are never shared.
- **Filing a shared note:** every member who sees a shared note puts it in
  one of their own folders, or in "No folder". It sits in "No folder" for a
  member until they file it.
- **Pin and archive per member:** each member pins, unpins, archives and
  unarchives a shared note for themselves only.
- **The note's colour** is the note's own, the same for everyone.
- Filing, pinning and archiving need only view
  ([0005](0005-edit-and-delete.md)). So do making, renaming, recolouring and
  deleting one's own folders, which are filing too.
- This differs from the shopping list, where archiving a list ends it for the
  family: in notes, archiving is filing, like a folder or a pin.

> Archive on a note is filing, like folder and pin: one member archiving a
> shared family memo (the Wi-Fi password) mustn't hide it from everyone. This
> differs from the shopping list, where archiving ends the list for the
> family; say so in the ADR. (the answerer)

## Reasons

- Moving a shared note between folders needs no permission rule: each member
  moves it only in their own notebook.
- One member archiving a family memo, such as the Wi-Fi password, mustn't
  hide it from everyone.
- No second level of sharing for folders.

## Alternatives rejected

- **Folders private or shared like notes, a shared note in one folder for
  everyone:** moving it changes every member's notebook and needs edit, and
  folders get a sharing switch of their own.
- **A shared note in its owner's folder, others see it under a "Shared" view
  only:** other members can't organise notes they use every day.
- **Archive for everyone, needing edit:** one member could hide a family memo
  from all the others.
