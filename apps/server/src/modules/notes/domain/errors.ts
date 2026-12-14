/** A notes rule refused the request; the HTTP adapter maps each kind to its problem. */
export abstract class NotesError extends Error {}

/** A note's title or text breaks the note rules (docs/notes/spec.md, Private and shared notes). */
export class InvalidNote extends NotesError {
  override readonly name = "InvalidNote";
}

/**
 * No note with the id that the caller sees. Another member's private note, or a note of another
 * family, is not found either, so no answer tells which notes exist.
 */
export class NoteNotFound extends NotesError {
  override readonly name = "NoteNotFound";
  constructor() {
    super("There is no such note.");
  }
}

/** Only a note's owner shares it or makes it private again (docs/notes/decisions/0005-edit-and-delete.md). */
export class NotNoteOwner extends NotesError {
  override readonly name = "NotNoteOwner";
  constructor() {
    super("Only the note's owner shares it or makes it private.");
  }
}

/** A note is deleted by its owner, or by a Parent or an admin once it is shared. */
export class NoteDeletionRefused extends NotesError {
  override readonly name = "NoteDeletionRefused";
  constructor() {
    super("Only the note's owner, a Parent or an admin deletes a shared note.");
  }
}

/**
 * No folder with the id among the caller's own. Another member's folder is not found either, so no
 * answer tells that it exists (docs/notes/decisions/0002-own-folders-pins-and-archive.md).
 */
export class FolderNotFound extends NotesError {
  override readonly name = "FolderNotFound";
  constructor() {
    super("There is no such folder.");
  }
}

/** A folder's name or colour breaks the folder rules (docs/notes/spec.md, Folders, pins and archive). */
export class InvalidFolder extends NotesError {
  override readonly name = "InvalidFolder";
}

/**
 * The note's title and text were saved since the version a save started from, so the save would
 * overwrite a change its member never saw; nothing is saved
 * (docs/notes/decisions/0003-version-check-on-save.md).
 */
export class NoteSavedSince extends NotesError {
  override readonly name = "NoteSavedSince";
  constructor() {
    super("The note was saved since you opened it.");
  }
}

/** No checklist item with the id on a note the caller sees, as for {@link NoteNotFound}. */
export class ChecklistItemNotFound extends NotesError {
  override readonly name = "ChecklistItemNotFound";
  constructor() {
    super("There is no such checklist item.");
  }
}

/** No version with the id in the history of the note: another note's, or one dropped as too old. */
export class NoteVersionNotFound extends NotesError {
  override readonly name = "NoteVersionNotFound";
  constructor() {
    super("There is no such version of the note.");
  }
}

/** A checklist item, or where it goes, breaks the checklist rules (docs/notes/spec.md). */
export class InvalidChecklistItem extends NotesError {
  override readonly name = "InvalidChecklistItem";
}
