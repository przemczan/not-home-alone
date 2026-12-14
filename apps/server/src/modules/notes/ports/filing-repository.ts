import type { Filing } from "../domain/filing.ts";

/**
 * Each member's filing of notes: one row per member per note, made the first time they file, pin
 * or archive it. Rows of a note made private stay, unread, so they come back when it is shared
 * again.
 */
export interface FilingRepository {
  /** The member's filing of the note, `unfiled` when they never filed it. */
  find(familyId: string, memberId: string, noteId: string): Filing;
  /** Saves the member's filing of the note, making its row the first time. */
  save(familyId: string, memberId: string, noteId: string, filing: Filing, at: Date): void;
  /** Moves the member's notes in the folder to No folder. */
  moveOutOfFolder(familyId: string, memberId: string, folderId: string, at: Date): void;
  /** Deletes every member's filing of the note. */
  deleteForNote(familyId: string, noteId: string): void;
}
