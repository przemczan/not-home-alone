import { and, desc, eq, getTableColumns, lt } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { NoteVersion, NoteVersionEntry } from "../../domain/note-version.ts";
import type { NoteVersionRepository } from "../../ports/note-version-repository.ts";
import { noteVersions } from "./schema.ts";

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteNoteVersionRepository implements NoteVersionRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  listOf(familyId: string, noteId: string): NoteVersionEntry[] {
    // The list never reads a version's text or checklist, only what its entry shows.
    const {
      text: _text,
      checklistItems: _checklistItems,
      ...entryColumns
    } = getTableColumns(noteVersions);
    return this.#db
      .select(entryColumns)
      .from(noteVersions)
      .where(and(eq(noteVersions.familyId, familyId), eq(noteVersions.noteId, noteId)))
      .orderBy(desc(noteVersions.number))
      .all();
  }

  latestOf(familyId: string, noteId: string): NoteVersion | undefined {
    return this.#db
      .select()
      .from(noteVersions)
      .where(and(eq(noteVersions.familyId, familyId), eq(noteVersions.noteId, noteId)))
      .orderBy(desc(noteVersions.number))
      .limit(1)
      .get();
  }

  find(familyId: string, noteId: string, versionId: string): NoteVersion | undefined {
    return this.#db
      .select()
      .from(noteVersions)
      .where(
        and(
          eq(noteVersions.familyId, familyId),
          eq(noteVersions.noteId, noteId),
          eq(noteVersions.id, versionId),
        ),
      )
      .get();
  }

  add(version: NoteVersion): void {
    this.#db.insert(noteVersions).values(version).run();
  }

  update(version: NoteVersion): void {
    const { title, text, checklistItems, savedAt } = version;
    this.#db
      .update(noteVersions)
      .set({ title, text, checklistItems, savedAt })
      .where(and(eq(noteVersions.familyId, version.familyId), eq(noteVersions.id, version.id)))
      .run();
  }

  dropOlderThan(familyId: string, noteId: string, firstKeptNumber: number): void {
    this.#db
      .delete(noteVersions)
      .where(
        and(
          eq(noteVersions.familyId, familyId),
          eq(noteVersions.noteId, noteId),
          lt(noteVersions.number, firstKeptNumber),
        ),
      )
      .run();
  }

  deleteForNote(familyId: string, noteId: string): void {
    this.#db
      .delete(noteVersions)
      .where(and(eq(noteVersions.familyId, familyId), eq(noteVersions.noteId, noteId)))
      .run();
  }
}
