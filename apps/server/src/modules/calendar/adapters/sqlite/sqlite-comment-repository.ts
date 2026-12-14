import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { Db } from "../../../../platform/database/open.ts";
import type { EventComment } from "../../domain/comment.ts";
import type { CommentRepository } from "../../ports/comment-repository.ts";
import { calendarEventComments, calendarEvents } from "./schema.ts";

/** The row a comment is on, joined to read its series and key. */
const commentedRow = alias(calendarEvents, "commented_row");

/**
 * Every query filters by `family_id`, so no call reads or changes another family's rows. A comment
 * is stored by the id of the row it is on; it is read back as its event's or series' id and, on a
 * changed occurrence, that occurrence's key.
 */
export class SqliteCommentRepository implements CommentRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  listComments(familyId: string, eventId: string, occurrence: string | null): EventComment[] {
    const onRow =
      occurrence === null
        ? and(eq(commentedRow.id, eventId), isNull(commentedRow.seriesId))
        : and(eq(commentedRow.seriesId, eventId), eq(commentedRow.originalStart, occurrence));
    return this.#selectComments()
      .where(and(eq(calendarEventComments.familyId, familyId), onRow))
      .orderBy(asc(calendarEventComments.createdAt), asc(calendarEventComments.id))
      .all();
  }

  findComment(familyId: string, commentId: string): EventComment | undefined {
    return this.#selectComments()
      .where(
        and(eq(calendarEventComments.familyId, familyId), eq(calendarEventComments.id, commentId)),
      )
      .get();
  }

  addComment(comment: EventComment): void {
    const { occurrence, eventId, ...stored } = comment;
    this.#db
      .insert(calendarEventComments)
      .values({ ...stored, eventId: this.#rowIdOf(comment.familyId, eventId, occurrence) })
      .run();
  }

  deleteComment(familyId: string, commentId: string): boolean {
    const result = this.#db
      .delete(calendarEventComments)
      .where(
        and(eq(calendarEventComments.familyId, familyId), eq(calendarEventComments.id, commentId)),
      )
      .run();
    return result.changes > 0;
  }

  /**
   * The event or series the comment is on, if the comment is of the member's own family. Asked by
   * notification delivery, which names the member but not the family, so the family is the
   * member's own.
   */
  eventOf(commentId: string, memberId: string): string | undefined {
    return this.#db
      .select({ eventId: sql<string>`coalesce(${commentedRow.seriesId}, ${commentedRow.id})` })
      .from(calendarEventComments)
      .innerJoin(commentedRow, eq(commentedRow.id, calendarEventComments.eventId))
      .where(
        and(
          eq(calendarEventComments.id, commentId),
          sql`${calendarEventComments.familyId} = (SELECT family_id FROM members WHERE id = ${memberId})`,
        ),
      )
      .get()?.eventId;
  }

  #selectComments() {
    return this.#db
      .select({
        id: calendarEventComments.id,
        familyId: calendarEventComments.familyId,
        eventId: sql<string>`coalesce(${commentedRow.seriesId}, ${commentedRow.id})`,
        occurrence: commentedRow.originalStart,
        authorId: calendarEventComments.authorId,
        body: calendarEventComments.body,
        createdAt: calendarEventComments.createdAt,
      })
      .from(calendarEventComments)
      .innerJoin(commentedRow, eq(commentedRow.id, calendarEventComments.eventId));
  }

  /** The id of the event's or series' row, or of its changed occurrence's with the key. */
  #rowIdOf(familyId: string, eventId: string, occurrence: string | null): string {
    if (occurrence === null) return eventId;
    const row = this.#db
      .select({ id: calendarEvents.id })
      .from(calendarEvents)
      .where(
        and(
          eq(calendarEvents.familyId, familyId),
          eq(calendarEvents.seriesId, eventId),
          eq(calendarEvents.originalStart, occurrence),
        ),
      )
      .get();
    if (row === undefined) throw new Error("The changed occurrence commented on isn't stored");
    return row.id;
  }
}

/**
 * The ids of the comments on these rows and on their changed occurrences, read through `db`, the
 * caller's transaction, before the rows are deleted and their comments go by cascade.
 */
export function commentIdsOf(db: Db, familyId: string, eventIds: readonly string[]): string[] {
  if (eventIds.length === 0) return [];
  const ids = [...eventIds];
  return db
    .select({ id: calendarEventComments.id })
    .from(calendarEventComments)
    .innerJoin(commentedRow, eq(commentedRow.id, calendarEventComments.eventId))
    .where(
      and(
        eq(calendarEventComments.familyId, familyId),
        or(inArray(commentedRow.id, ids), inArray(commentedRow.seriesId, ids)),
      ),
    )
    .all()
    .map((row) => row.id);
}
