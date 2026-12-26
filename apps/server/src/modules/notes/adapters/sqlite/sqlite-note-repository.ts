import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { ItemsMadeThrough } from "../../../../platform/modules/index.ts";
import { NOTE_PREVIEW_LENGTH, type Note, type NoteSummary } from "../../domain/note.ts";
import type { NoteRepository, NotesFilter } from "../../ports/note-repository.ts";
import { noteChecklistItems, noteFilings, noteFolders, notes, noteVersions } from "./schema.ts";

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteNoteRepository implements NoteRepository {
  readonly #db: Db;
  readonly #madeThrough: ItemsMadeThrough;

  constructor(db: Db, madeThrough: ItemsMadeThrough) {
    this.#db = db;
    this.#madeThrough = madeThrough;
  }

  listSeenBy(familyId: string, memberId: string, filter: NotesFilter): NoteSummary[] {
    // The list never reads a note's whole text, only the start the preview shows.
    const { text, ...summaryColumns } = getTableColumns(notes);
    const rows = this.#db
      .select({
        ...summaryColumns,
        preview: sql<string>`substr(${text}, 1, ${NOTE_PREVIEW_LENGTH})`,
        folderId: noteFilings.folderId,
        pinnedAt: noteFilings.pinnedAt,
        archivedAt: noteFilings.archivedAt,
        checklistCount: sql<number>`(${checklistCount()})`,
        checklistTickedCount: sql<number>`(${checklistCount(isNotNull(noteChecklistItems.tickedAt))})`,
      })
      .from(notes)
      .leftJoin(
        noteFilings,
        and(
          eq(noteFilings.familyId, notes.familyId),
          eq(noteFilings.noteId, notes.id),
          eq(noteFilings.memberId, memberId),
        ),
      )
      .where(
        and(
          eq(notes.familyId, familyId),
          seenByMember(memberId),
          filter.archived ? isNotNull(noteFilings.archivedAt) : isNull(noteFilings.archivedAt),
          folderCondition(filter.folder),
        ),
      )
      // SQLite sorts nulls first, so descending puts the notes not pinned after the pinned ones.
      .orderBy(desc(noteFilings.pinnedAt), desc(notes.updatedAt), asc(notes.id))
      .all();
    return rows.map(({ folderId, pinnedAt, archivedAt, ...summary }) => ({
      ...summary,
      filing: { folderId, pinnedAt, archivedAt },
    }));
  }

  find(familyId: string, noteId: string): Note | undefined {
    return this.#db
      .select()
      .from(notes)
      .where(and(eq(notes.familyId, familyId), eq(notes.id, noteId)))
      .get();
  }

  holding(familyId: string, memberId: string, words: readonly string[], limit: number): Note[] {
    const typed = words.join(" ");
    const checklistText = sql`SELECT group_concat(${noteChecklistItems.text}, char(10)) FROM ${noteChecklistItems} WHERE ${and(
      eq(noteChecklistItems.familyId, notes.familyId),
      eq(noteChecklistItems.noteId, notes.id),
    )}`;
    return this.#db
      .select()
      .from(notes)
      .where(
        and(
          eq(notes.familyId, familyId),
          seenByMember(memberId),
          sql`text_matches(${notes.title} || char(10) || ${notes.text} || char(10) || coalesce((${checklistText}), ''), ${typed})`,
        ),
      )
      .orderBy(
        desc(sql`text_matches(${notes.title}, ${typed})`),
        desc(notes.updatedAt),
        asc(notes.id),
      )
      .limit(limit)
      .all();
  }

  add(note: Note): void {
    this.#db.insert(notes).values(note).run();
    this.#madeThrough.added(note.id);
  }

  update(note: Note): void {
    const { shared, colour } = note;
    this.#db
      .update(notes)
      .set({ shared, colour })
      .where(and(eq(notes.familyId, note.familyId), eq(notes.id, note.id)))
      .run();
    this.#madeThrough.changed(note.id);
  }

  saveContent(note: Note, baseVersion: number): boolean {
    const { title, text, version, updatedAt, updatedBy } = note;
    const { changes } = this.#db
      .update(notes)
      .set({ title, text, version, updatedAt, updatedBy })
      .where(
        and(
          eq(notes.familyId, note.familyId),
          eq(notes.id, note.id),
          eq(notes.version, baseVersion),
        ),
      )
      .run();
    if (changes > 0) this.#madeThrough.changed(note.id);
    return changes > 0;
  }

  delete(familyId: string, noteId: string): void {
    this.#db
      .delete(notes)
      .where(and(eq(notes.familyId, familyId), eq(notes.id, noteId)))
      .run();
    this.#madeThrough.removed([noteId]);
  }
}

/**
 * The notes the member sees: their own, and the family's shared ones. Every read of filing joins
 * through it, so the filing of a note made private stays hidden until it is shared again.
 */
export function seenByMember(memberId: string | typeof noteFilings.memberId): SQL {
  const seen = or(eq(notes.ownerId, memberId), eq(notes.shared, true));
  if (seen === undefined) throw new Error("The seen-by-member condition came out empty");
  return seen;
}

/** How many items the listed note's checklist has, of those matching `condition` when given. */
function checklistCount(condition?: SQL) {
  return sql`SELECT count(*) FROM ${noteChecklistItems} WHERE ${and(
    eq(noteChecklistItems.familyId, notes.familyId),
    eq(noteChecklistItems.noteId, notes.id),
    condition,
  )}`;
}

function folderCondition(folder: NotesFilter["folder"]): SQL | undefined {
  if (folder === "all") return undefined;
  if (folder === "none") return isNull(noteFilings.folderId);
  return eq(noteFilings.folderId, folder.folderId);
}

/**
 * Deletes a removed member's folders, their filing, other members' filing of their private notes,
 * those notes' checklist items and versions, and then those private notes, through `db`, the
 * platform's open transaction. Their shared notes stay under their name, with their colour, every
 * checklist item, those they added or ticked too, and every version, those they saved too
 * (docs/modules/decisions/0012-removed-member-handler.md). Answers the deleted notes' ids.
 */
export function deleteRemovedMembersNotes(db: Db, familyId: string, memberId: string): string[] {
  const privateNotes = and(
    eq(notes.familyId, familyId),
    eq(notes.ownerId, memberId),
    eq(notes.shared, false),
  );
  db.delete(noteFilings)
    .where(and(eq(noteFilings.familyId, familyId), eq(noteFilings.memberId, memberId)))
    .run();
  db.delete(noteFilings)
    .where(
      and(
        eq(noteFilings.familyId, familyId),
        inArray(noteFilings.noteId, db.select({ id: notes.id }).from(notes).where(privateNotes)),
      ),
    )
    .run();
  db.delete(noteChecklistItems)
    .where(
      and(
        eq(noteChecklistItems.familyId, familyId),
        inArray(
          noteChecklistItems.noteId,
          db.select({ id: notes.id }).from(notes).where(privateNotes),
        ),
      ),
    )
    .run();
  db.delete(noteVersions)
    .where(
      and(
        eq(noteVersions.familyId, familyId),
        inArray(noteVersions.noteId, db.select({ id: notes.id }).from(notes).where(privateNotes)),
      ),
    )
    .run();
  db.delete(noteFolders)
    .where(and(eq(noteFolders.familyId, familyId), eq(noteFolders.memberId, memberId)))
    .run();
  const deleted = db.delete(notes).where(privateNotes).returning({ id: notes.id }).all();
  return deleted.map(({ id }) => id);
}

/**
 * Deletes every note of the family, with its folders, filing, checklist items and versions, through
 * `db`, the open transaction.
 */
export function deleteNotesData(db: Db, familyId: string): void {
  db.delete(noteVersions).where(eq(noteVersions.familyId, familyId)).run();
  db.delete(noteFilings).where(eq(noteFilings.familyId, familyId)).run();
  db.delete(noteChecklistItems).where(eq(noteChecklistItems.familyId, familyId)).run();
  db.delete(noteFolders).where(eq(noteFolders.familyId, familyId)).run();
  db.delete(notes).where(eq(notes.familyId, familyId)).run();
}
