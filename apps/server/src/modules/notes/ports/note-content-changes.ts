/**
 * Told of every change to a note's content (its title and text, or its checklist's items, places
 * and indents; never a tick), inside the change's transaction, so what it records is kept or
 * rolled back with the change (docs/notes/decisions/0004-version-history.md).
 */
export interface NoteContentChanges {
  /** The member `by` changed the note's content at `at`. */
  contentChanged(familyId: string, noteId: string, by: string, at: Date): void;
}
