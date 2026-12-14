import type { Note, NoteSummary } from "../domain/note.ts";

/**
 * The family's notes; every call names the family it reads or changes, and an id of another family
 * is never found.
 */
export interface NoteRepository {
  /** The member's own notes and the family's shared ones, last updated first. */
  listSeenBy(familyId: string, memberId: string): NoteSummary[];
  /** Any note of the family, private or shared; whether the caller sees it is the domain's rule. */
  find(familyId: string, noteId: string): Note | undefined;
  add(note: Note): void;
  /** Saves the note's title, text, sharing, `updatedAt` and `updatedBy`. */
  update(note: Note): void;
  /** Deletes the note for good; there is no bin. */
  delete(familyId: string, noteId: string): void;
}
