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
