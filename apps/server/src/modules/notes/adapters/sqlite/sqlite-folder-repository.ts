import { and, asc, count, eq, getTableColumns, isNull, sql } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { Folder, FolderSummary } from "../../domain/folder.ts";
import type { FolderRepository } from "../../ports/folder-repository.ts";
import { noteFilings, noteFolders, notes } from "./schema.ts";
import { seenByMember } from "./sqlite-note-repository.ts";

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteFolderRepository implements FolderRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  listOf(familyId: string, memberId: string): FolderSummary[] {
    return this.#summaries()
      .where(and(eq(noteFolders.familyId, familyId), eq(noteFolders.memberId, memberId)))
      .orderBy(asc(noteFolders.name), asc(noteFolders.createdAt), asc(noteFolders.id))
      .all();
  }

  findSummary(familyId: string, memberId: string, folderId: string): FolderSummary | undefined {
    return this.#summaries()
      .where(
        and(
          eq(noteFolders.familyId, familyId),
          eq(noteFolders.memberId, memberId),
          eq(noteFolders.id, folderId),
        ),
      )
      .get();
  }

  find(familyId: string, folderId: string): Folder | undefined {
    return this.#db
      .select()
      .from(noteFolders)
      .where(and(eq(noteFolders.familyId, familyId), eq(noteFolders.id, folderId)))
      .get();
  }

  add(folder: Folder): void {
    this.#db.insert(noteFolders).values(folder).run();
  }

  update(folder: Folder): void {
    const { name, colour, updatedAt } = folder;
    this.#db
      .update(noteFolders)
      .set({ name, colour, updatedAt })
      .where(and(eq(noteFolders.familyId, folder.familyId), eq(noteFolders.id, folder.id)))
      .run();
  }

  delete(familyId: string, folderId: string): void {
    this.#db
      .delete(noteFolders)
      .where(and(eq(noteFolders.familyId, familyId), eq(noteFolders.id, folderId)))
      .run();
  }

  /**
   * Folders with their count of notes the member sees in them, not archived: the same join as the
   * list, so a note made private drops out of the count until it is shared again.
   */
  #summaries() {
    const noteCount = this.#db
      .select({ count: count() })
      .from(noteFilings)
      .innerJoin(
        notes,
        and(eq(notes.familyId, noteFilings.familyId), eq(notes.id, noteFilings.noteId)),
      )
      .where(
        and(
          eq(noteFilings.familyId, noteFolders.familyId),
          eq(noteFilings.memberId, noteFolders.memberId),
          eq(noteFilings.folderId, noteFolders.id),
          isNull(noteFilings.archivedAt),
          seenByMember(noteFilings.memberId),
        ),
      );
    return this.#db
      .select({ ...getTableColumns(noteFolders), noteCount: sql<number>`(${noteCount})` })
      .from(noteFolders)
      .$dynamic();
  }
}

