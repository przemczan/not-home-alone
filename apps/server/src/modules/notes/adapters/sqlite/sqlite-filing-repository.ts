import { and, eq } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import { unfiled, type Filing } from "../../domain/filing.ts";
import type { FilingRepository } from "../../ports/filing-repository.ts";
import { noteFilings } from "./schema.ts";

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteFilingRepository implements FilingRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  find(familyId: string, memberId: string, noteId: string): Filing {
    const row = this.#db
      .select({
        folderId: noteFilings.folderId,
        pinnedAt: noteFilings.pinnedAt,
        archivedAt: noteFilings.archivedAt,
      })
      .from(noteFilings)
      .where(
        and(
          eq(noteFilings.familyId, familyId),
          eq(noteFilings.memberId, memberId),
          eq(noteFilings.noteId, noteId),
        ),
      )
      .get();
    return row ?? unfiled;
  }

  save(familyId: string, memberId: string, noteId: string, filing: Filing, at: Date): void {
    const { folderId, pinnedAt, archivedAt } = filing;
    this.#db
      .insert(noteFilings)
      .values({ familyId, memberId, noteId, folderId, pinnedAt, archivedAt, updatedAt: at })
      .onConflictDoUpdate({
        target: [noteFilings.familyId, noteFilings.memberId, noteFilings.noteId],
        set: { folderId, pinnedAt, archivedAt, updatedAt: at },
      })
      .run();
  }

  moveOutOfFolder(familyId: string, memberId: string, folderId: string, at: Date): void {
    this.#db
      .update(noteFilings)
      .set({ folderId: null, updatedAt: at })
      .where(
        and(
          eq(noteFilings.familyId, familyId),
          eq(noteFilings.memberId, memberId),
          eq(noteFilings.folderId, folderId),
        ),
      )
      .run();
  }

  deleteForNote(familyId: string, noteId: string): void {
    this.#db
      .delete(noteFilings)
      .where(and(eq(noteFilings.familyId, familyId), eq(noteFilings.noteId, noteId)))
      .run();
  }
}
