import { and, asc, desc, eq, getTableColumns, or, sql } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import { NOTE_PREVIEW_LENGTH, type Note, type NoteSummary } from "../../domain/note.ts";
import type { NoteRepository } from "../../ports/note-repository.ts";
import { notes } from "./schema.ts";

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteNoteRepository implements NoteRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  listSeenBy(familyId: string, memberId: string): NoteSummary[] {
    // The list never reads a note's whole text, only the start the preview shows.
    const { text, ...summaryColumns } = getTableColumns(notes);
    return this.#db
      .select({
        ...summaryColumns,
        preview: sql<string>`substr(${text}, 1, ${NOTE_PREVIEW_LENGTH})`,
      })
      .from(notes)
      .where(
        and(eq(notes.familyId, familyId), or(eq(notes.ownerId, memberId), eq(notes.shared, true))),
      )
      .orderBy(desc(notes.updatedAt), asc(notes.id))
      .all();
  }

  find(familyId: string, noteId: string): Note | undefined {
    return this.#db
      .select()
      .from(notes)
      .where(and(eq(notes.familyId, familyId), eq(notes.id, noteId)))
      .get();
  }

  add(note: Note): void {
    this.#db.insert(notes).values(note).run();
  }

  update(note: Note): void {
    const { title, text, shared, updatedAt, updatedBy } = note;
    this.#db
      .update(notes)
      .set({ title, text, shared, updatedAt, updatedBy })
      .where(and(eq(notes.familyId, note.familyId), eq(notes.id, note.id)))
      .run();
  }

  delete(familyId: string, noteId: string): void {
    this.#db
      .delete(notes)
      .where(and(eq(notes.familyId, familyId), eq(notes.id, noteId)))
      .run();
  }
}

/**
 * Deletes a removed member's private notes through `db`, the platform's open transaction; their
 * shared notes stay under their name (docs/modules/decisions/0012-removed-member-handler.md).
 */
export function deleteRemovedMembersNotes(db: Db, familyId: string, memberId: string): void {
  db.delete(notes)
    .where(and(eq(notes.familyId, familyId), eq(notes.ownerId, memberId), eq(notes.shared, false)))
    .run();
}

/** Deletes every note of the family through `db`, the platform's open transaction. */
export function deleteNotesData(db: Db, familyId: string): void {
  db.delete(notes).where(eq(notes.familyId, familyId)).run();
}
