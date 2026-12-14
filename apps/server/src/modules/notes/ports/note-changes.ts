import type { Folder } from "../domain/folder.ts";
import type { Note } from "../domain/note.ts";

/**
 * Tells open screens what changed, by ids only, so they fetch what they show again. Called after
 * the change has committed, never for a change that didn't happen. Each takes the note as it is
 * now, or as it was before it was deleted, as who hears of it depends on whether it is shared.
 */
export interface NoteChanges {
  noteCreated(note: Note): void;
  /** Names the note's `updatedBy` as who saved it, and its version now. */
  noteSaved(note: Note): void;
  noteShown(note: Note): void;
  noteHidden(note: Note): void;
  noteDeleted(note: Note): void;
  noteRecoloured(note: Note): void;
  /** The member filed, pinned, unpinned, archived or unarchived the note: only they hear it. */
  noteFiled(noteId: string, memberId: string): void;
  /** An item was added to the note's checklist. */
  checklistItemAdded(note: Note, itemId: string): void;
  /** A checklist item's text or indent changed. */
  checklistItemChanged(note: Note, itemId: string): void;
  checklistItemTicked(note: Note, itemId: string): void;
  checklistItemUnticked(note: Note, itemId: string): void;
  checklistItemMoved(note: Note, itemId: string): void;
  checklistItemDeleted(note: Note, itemId: string): void;
  /** The folder was made, renamed or recoloured: only its member hears it. */
  folderSaved(folder: Folder): void;
  /** The folder was deleted: only its member hears it. */
  folderDeleted(folder: Folder): void;
}
