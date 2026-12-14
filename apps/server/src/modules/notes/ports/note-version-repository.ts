import type { NoteVersion, NoteVersionEntry } from "../domain/note-version.ts";

/**
 * Notes' version history; every call names the family, and an id of another family is never found.
 * Whether the caller sees a version's note is the domain's rule.
 */
export interface NoteVersionRepository {
  /** The note's versions, newest first, without their text and checklist. */
  listOf(familyId: string, noteId: string): NoteVersionEntry[];
  /** The note's version with the highest number. */
  latestOf(familyId: string, noteId: string): NoteVersion | undefined;
  /** The version, only when it is in the note's history. */
  find(familyId: string, noteId: string, versionId: string): NoteVersion | undefined;
  add(version: NoteVersion): void;
  /** Saves a version a save folded into: its title, text, checklist items and `savedAt`. */
  update(version: NoteVersion): void;
  /** Drops the note's versions numbered below `firstKeptNumber`. */
  dropOlderThan(familyId: string, noteId: string, firstKeptNumber: number): void;
  /** Deletes the note's history, before the note itself is deleted. */
  deleteForNote(familyId: string, noteId: string): void;
}
