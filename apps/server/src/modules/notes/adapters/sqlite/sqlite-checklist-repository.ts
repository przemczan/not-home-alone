import { and, asc, eq } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { ItemsMadeThrough } from "../../../../platform/modules/index.ts";
import type { ChecklistItem } from "../../domain/checklist-item.ts";
import type { ChecklistRepository } from "../../ports/checklist-repository.ts";
import { noteChecklistItems } from "./schema.ts";

type ChecklistItemRow = typeof noteChecklistItems.$inferSelect;

/**
 * Every query filters by `family_id`, so no call reads or changes another family's rows. A change
 * of an item is a change of its note in the made-through record.
 */
export class SqliteChecklistRepository implements ChecklistRepository {
  readonly #db: Db;
  readonly #madeThrough: ItemsMadeThrough;

  constructor(db: Db, madeThrough: ItemsMadeThrough) {
    this.#db = db;
    this.#madeThrough = madeThrough;
  }

  listOf(familyId: string, noteId: string): ChecklistItem[] {
    return this.#db
      .select()
      .from(noteChecklistItems)
      .where(and(eq(noteChecklistItems.familyId, familyId), eq(noteChecklistItems.noteId, noteId)))
      .orderBy(asc(noteChecklistItems.position), asc(noteChecklistItems.id))
      .all()
      .map(itemOf);
  }

  find(familyId: string, itemId: string): ChecklistItem | undefined {
    const row = this.#db
      .select()
      .from(noteChecklistItems)
      .where(and(eq(noteChecklistItems.familyId, familyId), eq(noteChecklistItems.id, itemId)))
      .get();
    return row === undefined ? undefined : itemOf(row);
  }

  add(item: ChecklistItem): void {
    this.#db.insert(noteChecklistItems).values(rowOf(item)).run();
    this.#madeThrough.changed(item.noteId);
  }

  update(item: ChecklistItem): void {
    const { text, indent, position, tickedBy, tickedAt, updatedBy, updatedAt } = rowOf(item);
    this.#db
      .update(noteChecklistItems)
      .set({ text, indent, position, tickedBy, tickedAt, updatedBy, updatedAt })
      .where(
        and(eq(noteChecklistItems.familyId, item.familyId), eq(noteChecklistItems.id, item.id)),
      )
      .run();
    this.#madeThrough.changed(item.noteId);
  }

  renumber(items: readonly ChecklistItem[]): void {
    for (const item of items) {
      this.#db
        .update(noteChecklistItems)
        .set({ position: item.position })
        .where(
          and(eq(noteChecklistItems.familyId, item.familyId), eq(noteChecklistItems.id, item.id)),
        )
        .run();
    }
  }

  delete(familyId: string, itemId: string): void {
    const deleted = this.#db
      .delete(noteChecklistItems)
      .where(and(eq(noteChecklistItems.familyId, familyId), eq(noteChecklistItems.id, itemId)))
      .returning({ noteId: noteChecklistItems.noteId })
      .get();
    if (deleted !== undefined) this.#madeThrough.changed(deleted.noteId);
  }

  deleteForNote(familyId: string, noteId: string): void {
    this.#db
      .delete(noteChecklistItems)
      .where(and(eq(noteChecklistItems.familyId, familyId), eq(noteChecklistItems.noteId, noteId)))
      .run();
  }

  replaceChecklistItems(familyId: string, noteId: string, items: readonly ChecklistItem[]): void {
    this.deleteForNote(familyId, noteId);
    if (items.length === 0) return;
    this.#db
      .insert(noteChecklistItems)
      .values(items.map((item) => rowOf({ ...item, familyId, noteId })))
      .run();
  }
}

function itemOf(row: ChecklistItemRow): ChecklistItem {
  const { tickedBy, tickedAt, ...fields } = row;
  // The CHECK constraint keeps both set or both null.
  const ticked = tickedBy !== null && tickedAt !== null ? { by: tickedBy, at: tickedAt } : null;
  return { ...fields, ticked };
}

function rowOf(item: ChecklistItem): ChecklistItemRow {
  const { ticked, ...fields } = item;
  return { ...fields, tickedBy: ticked?.by ?? null, tickedAt: ticked?.at ?? null };
}
