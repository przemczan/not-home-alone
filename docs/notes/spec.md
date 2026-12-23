# Notes spec

Notes is a module for Markdown notes and checklists, private by default and
shared with the family by their owner: who sees a note, folders, editing at
the same time, version history, and who may do what.

## The module

- It is one of the five initial modules, and can be switched off for the
  whole instance ([modules](../modules/spec.md)).
- Members use it, each with their own account
  ([accounts-and-access](../accounts-and-access/spec.md)).
- familyhub.pl's notes are the model; which features are in now and later is
  in [product 0007](../product/decisions/0007-notes-scope.md).
- It needs a connection; offline use comes later
  ([product 0011](../product/decisions/0011-across-modules.md)).

## Private and shared notes

- Every note has an owner, the member who made it. A new note is **private**:
  only its owner sees it, never a Parent or an admin
  ([0001](decisions/0001-private-by-default.md),
  [accounts 0011](../accounts-and-access/decisions/0011-permissions-and-item-ownership.md)).
- The owner may **share** a note with the family, and make it private again,
  at any time. A shared note is seen by every member with view on notes and
  changed by every member with edit.
- Made private again, a note and its whole history leave the other members'
  screens. Their own folder, pin and archive for it are kept, hidden, and come
  back if the owner shares it again.
- Notes aren't shared with chosen members.
- A note has a title of up to 200 characters, once trimmed, and Markdown text
  of up to 100,000 characters. Either may be empty, never both: text of only
  spaces counts as empty. A note made with checklist items may have neither.
- **A new note is a draft until it is saved.** "New note" and "New checklist"
  open one page, `/notes/new`, in its note or checklist mode
  (`?checklist=1`); neither sends anything. The draft holds a title, the text
  and the checklist items, the one the mode doesn't open folded away. Save
  drops empty items and makes the note in one request, its items in their
  order with their indents, then opens it; a checklist left without a title
  saves as "Checklist". Cancel, Back or a link elsewhere make nothing; with a
  title, text or an item in the draft they ask "Leave this draft?" first, and
  a reload asks through the browser.
- New and edited notes are the one form on a full page, with a sticky footer
  ([design-system spec](../design-system/spec.md), Forms). An open note shows
  the footer only while its title or text has changes not saved, and leaving
  it then asks first.
- A private note shows only for its owner in search.
- **Links from other modules** reach shared notes only: a link to a private
  note shows "Not available" to everyone, its owner included. A link shows
  the note's title; without one, the first line of its text that isn't
  empty, with leading Markdown marks trimmed. It opens `/notes/<id>`
  ([modules 0017](../modules/decisions/0017-links-as-built.md)).
- When a member is removed, their private notes and their folders go; their
  shared notes stay under their name marked removed, and their filing of
  other members' notes goes
  ([modules 0012](../modules/decisions/0012-removed-member-handler.md)).

## Folders, pins and archive

- Folders belong to one member and are never shared
  ([0002](decisions/0002-own-folders-pins-and-archive.md)).
- Folders are each member's own: they make, rename, recolour and delete them,
  and no other member ever sees them. Another member's folder answers as not
  found.
- A folder name is trimmed, 1 to 40 characters, and may repeat. There is no
  limit on the number of folders. A folder always has a colour.
- Note and folder colours are the eight member colours, shown as their subtle
  tint ([design-system 0007](../design-system/decisions/0007-member-colours.md)).
  A note may also have "No colour".
- Every member files a note they see in one of their own folders or in "No
  folder", where it sits until they file it.
- Each member pins, archives and unarchives a note they see for themselves
  only; it stays as it is for everyone else. Filing, pin and archive cover any
  note the member sees, their own private notes included, and need view only
  ([0005](decisions/0005-edit-and-delete.md)). They never change
  another member's notes page.
- Archiving a note unpins it. An archived note shows only in Archive. Pinning
  an archived note takes it out of Archive. Pinning a note that is already
  pinned keeps its pin time.
- The notes list shows pinned notes first, the latest pinned first, then the
  rest by last updated. A folder's note count leaves out archived notes.
  Listing a folder that isn't the member's own answers not found.
- Deleting a folder moves its notes to "No folder". It never deletes them, as
  they may be other members' notes.
- A note's colour is the same for everyone. It needs edit, like saving the
  note's content: for a private note its owner, for a shared note anyone with
  edit. A colour change isn't an update: it doesn't change "last updated" or
  the list order.
- When a note is made private, other members' filing, pins and archive for it
  are kept but hidden, and come back unchanged if it is shared again. Removing
  a member deletes their folders, their filing, and other members' filing of
  their private notes. Deleting a note, or the family's data, deletes its
  filing.

## Editing at the same time

- Two members may edit one shared note at once
  ([0003](decisions/0003-version-check-on-save.md)).
- A save of the title and text names the note's version it started from. If
  the note was saved since, the server refuses it, and the editor shows the
  newer title and text and who saved them: the member saves their own over
  it, keeps theirs as a new private note in No folder, or discards theirs
  and takes the newer version, so closing the choice never leaves a draft
  that can only clash again.
- An open note shows "Saved by {name}" when another member saves it. With
  no unsaved changes the note reloads quietly; with unsaved changes it stays
  as the member left it, and the banner warns that saving will ask which to
  keep.
- Every note has a title, Markdown text and a checklist of 0 or more items;
  there are no separate checklist notes. A note with items shows its
  checklist under the text; one without offers "Add checklist". "New
  checklist" on the notes page opens a draft (Private and shared notes), its
  first item focused; the note and its items are made together on Save, so
  its version 1 holds them.
- A checklist's items are rows of their own, not Markdown. Each item saves on
  its own (text, tick, order, indent), outside the version check, so ticks
  never clash. Item changes and ticks don't change the note's version or its
  last updated, so ticking doesn't reorder anyone's list.
- An item's text is 1 to 200 characters, and a note holds at most 200
  items. An item is indented one level at most.
- Items are reordered with Move up and Move down in the item's menu, or
  Alt+↑ and Alt+↓. Enter adds an item below at the same indent, Tab and
  Shift+Tab indent and outdent, and Backspace in an empty item deletes it.
  A draft's items take the same keys.
- Ticking needs edit, like any other change to a note; a member with view
  sees the items read-only. Cards show how many items are done ("3 of 5
  done").
- The editor is Tiptap 3: members see formatted text, and the text is stored
  as Markdown ([design-system 0012](../design-system/decisions/0012-tiptap-markdown-editor.md)).

## Version history

- Each note keeps its **last 20 versions**: snapshots of its title, text and
  checklist items, with who saved each and when
  ([0004](decisions/0004-version-history.md)).
- Only content changes make a version: not ticks, folder, pin, archive or
  colour. Saves by the same member within 10 minutes count as one version.
- Whoever sees the note sees its history. The owner restores a private
  note's version, any member with edit a shared note's. Restoring adds a new
  version.
- Deleting a note deletes its history.
- **Making a note records version 1**, so a note's first text can be got back
  after someone saves over it.
- **The 10 minutes run from the version's first save**, not its last, so a
  long editing session still leaves a version every 10 minutes. A save by
  another member in between, or a restore, starts a new version; nothing
  folds into a restore.
- Versions are numbered per note ("Version 14"); a number is never reused
  once older versions are dropped.
- **Restoring checklist items:** an item still on the checklist keeps its
  current tick; an item that comes back takes the tick it had in the version.
  A restore never unticks a list.
- **A restore names no version it started from.** It is a deliberate
  overwrite: the version it replaces stays in the history, and the note's
  version goes one higher, so a save another member started earlier is
  refused as saved since ([0003](decisions/0003-version-check-on-save.md)).
  Restoring sends `note-saved`, so open notes show "Saved by" with the
  restored text and checklist.
- Removing a member deletes the versions of their private notes; their
  versions on shared notes stay under their name, marked removed.

## Send to chat

- A shared note's ⋯ menu, on its page and on its card, holds "Send to chat",
  before Delete. It posts a link to the note in a conversation the member
  picks ([chat](../chat/spec.md#send-to-chat)).
- It is shown only for a shared note, while chat is switched on, and for a
  member with edit on chat. A private note, one that isn't shared, never shows
  it, as nobody else could open the link
  ([modules 0017](../modules/decisions/0017-links-as-built.md)).
- Sending needs view on notes. It needs a connection, and nothing waits in
  an outbox.

## Who may do what

**Role defaults** ([accounts 0017](../accounts-and-access/decisions/0017-role-defaults-per-module.md)): a Parent and a Child both start with edit; an admin changes them per member, and a Parent a Child's.

The default meaning of edit and delete applies
([modules 0011](../modules/decisions/0011-edit-and-delete-default.md)), with
the departures in bold ([0005](decisions/0005-edit-and-delete.md)):

| Action | Needs |
|---|---|
| See shared notes and their history | view |
| **File, pin, archive or unarchive a shared note for oneself** (departure) | view |
| **Make, rename, recolour or delete one's own folders** (departure) | view |
| Send a shared note to chat (also needs edit on chat) | view |
| Make a note | edit |
| Change a shared note's title, text, colour or checklist items | edit |
| Tick or untick a checklist item | edit |
| Restore a version of a shared note | edit |
| **Share a note, or make it private again** (departure) | its owner |
| Delete a note | its owner, a Parent or an admin |

- A private note is seen and changed only by its owner.
- Every change to a note needs edit, a member's own notes included: with
  view, their notebook is read-only, and they can't make a note, change,
  share or delete one, even their own. (The view departures above come with
  folders, pins and archive.)
- Deleting a note is final; there is no bin.

## On the phone

The mobile app's notes behave as the web's, with the same rules and
permissions ([mobile-app design](../mobile-app/design/new-design.html)).

- **Notes** opens from More. The member's folders, as chips, sit above the
  pinned notes and the other notes. Over 20 notes, the chips and the section
  titles show counts, and the other notes split into This week, This month and
  Earlier.
- **The list's options** lead to a new checklist, a new folder, the notes in no
  folder and the archived ones. A folder, No folder and the archive each open on
  their own screen; a folder's options rename, recolour and delete it.
- **A note's actions** open in the dock, from the open note's dots or by
  holding its row: pin, move to a folder, archive, colour, share, send to chat,
  copy link, history and delete, each shown as the member's permissions allow.
  Pin, move, archive and colour offer Undo on a snackbar. Archiving or deleting
  the open note goes back to the list, which says so. The open note's
  options also offer "Add checklist" while the note has no items.
- **The dock's field** finds and adds: what matches shows first, and "Add … as
  a note" last, which opens a new note with that title.
- **Finding** filters the notes already loaded, on the phone, by their titles and
  first characters; the server has no notes search.
- **Online only:** there is no copy on the phone. Offline, the notes shown stay
  readable, the field to add one is greyed and says why, and any other change is
  off with a snackbar saying so.
- **The editor** shows formatted text, never Markdown marks, with its tools
  in the dock, in the field's place, for bold, italic, heading, both kinds of list, quote and link,
  then undo and redo. It writes the Markdown the web's editor writes, and keeps
  any other Markdown, such as a code block written on the web, as it is
  ([mobile-app README](../mobile-app/README.md#answered-questions)).
- **Autosave instead of Save:** where the web has a Save footer, the phone
  saves an open note about a second after typing stops, and on Back, showing
  "Saving…" then "Saved". Every save still names the version it started from,
  and a refused save opens the same choice as on the web, in the dock, in a
  panel that Back can't close.
- **A checklist** takes a new item in the dock's field and is ticked by the
  circle. A tap on an item opens it in the dock, to change its text, move it up,
  down, in or out, or delete it.
- **A new note or checklist** stays on the phone until the member is done with
  it: the check, "Save the note" in its options, or Back makes the note with its
  items, then sets the pin, folder, colour and sharing picked for it. When that
  fails halfway, trying again sets what is left and never makes the note twice.
  Going to another screen or app makes it too, and the note is open on return.
  An empty draft makes nothing.
- **History** lists the last 20 versions in the note's dock, newest first; a
  version opens read-only on its own screen, what the note no longer has
  marked. "Restore this version", for whoever may restore, does it at once,
  with Undo.

## Later

- Photo notes, voice notes and drawings
  ([product 0007](../product/decisions/0007-notes-scope.md)).
- Live merging of edits, with cursors, if editing at the same time turns out
  common ([0003](decisions/0003-version-check-on-save.md)).
