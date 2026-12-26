import type { Note, NoteSummary } from "../domain/note.ts";

/** Which of the member's notes the list shows, by the member's own filing. */
export interface NotesFilter {
  /** Every folder, No folder only, or one of the member's own folders. */
  readonly folder: "all" | "none" | { readonly folderId: string };
  /** The member's Archive, or the notes they didn't archive. */
  readonly archived: boolean;
}

/**
 * The family's notes; every call names the family it reads or changes, and an id of another family
 * is never found.
 */
export interface NoteRepository {
  /**
   * The member's own notes and the family's shared ones, with the member's filing, filtered by it:
   * pinned first (latest pinned first), then last updated first, with their checklist counts.
   */
  listSeenBy(familyId: string, memberId: string, filter: NotesFilter): NoteSummary[];
  /** Any note of the family, private or shared; whether the caller sees it is the domain's rule. */
  find(familyId: string, noteId: string): Note | undefined;
  /**
   * The notes the member sees whose title, text or checklist holds every word, archived ones too:
   * those matching by title first, then last updated first, at most `limit`.
   */
  holding(familyId: string, memberId: string, words: readonly string[], limit: number): Note[];
  add(note: Note): void;
  /** Saves the note's sharing and colour; neither is a save of its content. */
  update(note: Note): void;
  /**
   * Saves the note's title, text, version, `updatedAt` and `updatedBy`, only while the stored note
   * is still at `baseVersion`; false when it isn't, and nothing was saved.
   */
  saveContent(note: Note, baseVersion: number): boolean;
  /**
   * Deletes the note for good; there is no bin. Its filings, checklist items and versions go
   * first, by `FilingRepository`, `ChecklistRepository` and `NoteVersionRepository`.
   */
  delete(familyId: string, noteId: string): void;
}
