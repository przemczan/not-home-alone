import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Db } from "../../../../platform/database/open.ts";
import type { TaskComment } from "../../domain/comment.ts";
import type { CommentRepository } from "../../ports/comment-repository.ts";
import { taskComments } from "./schema.ts";

/**
 * Accounts' `members` table by its name and the columns read here. Accounts owns it; a removed
 * member's row stays, marked removed, so it is still found. Outside schema.ts, so drizzle-kit
 * never takes it for a table of this module.
 */
const members = sqliteTable("members", {
  id: text("id").primaryKey(),
  familyId: text("family_id").notNull(),
});

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteCommentRepository implements CommentRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  listComments(familyId: string, taskId: string): TaskComment[] {
    return this.#db
      .select()
      .from(taskComments)
      .where(and(eq(taskComments.familyId, familyId), eq(taskComments.taskId, taskId)))
      .orderBy(asc(taskComments.createdAt), asc(taskComments.id))
      .all();
  }

  findComment(familyId: string, commentId: string): TaskComment | undefined {
    return this.#db
      .select()
      .from(taskComments)
      .where(and(eq(taskComments.familyId, familyId), eq(taskComments.id, commentId)))
      .get();
  }

  addComment(comment: TaskComment): void {
    this.#db.insert(taskComments).values(comment).run();
  }

  deleteComment(familyId: string, commentId: string): boolean {
    const result = this.#db
      .delete(taskComments)
      .where(and(eq(taskComments.familyId, familyId), eq(taskComments.id, commentId)))
      .run();
    return result.changes > 0;
  }

  commentIdsOf(familyId: string, taskId: string): string[] {
    return this.#db
      .select({ id: taskComments.id })
      .from(taskComments)
      .where(and(eq(taskComments.familyId, familyId), eq(taskComments.taskId, taskId)))
      .all()
      .map((row) => row.id);
  }

  familyMembersOf(familyId: string, memberIds: readonly string[]): ReadonlySet<string> {
    if (memberIds.length === 0) return new Set();
    const rows = this.#db
      .select({ id: members.id })
      .from(members)
      .where(and(eq(members.familyId, familyId), inArray(members.id, [...memberIds])))
      .all();
    return new Set(rows.map((row) => row.id));
  }

  /**
   * The task of the comment, if the comment is of the member's own family. Asked by notification
   * delivery, which names the member but not the family, so the family is the member's own.
   */
  taskOf(commentId: string, memberId: string): string | undefined {
    return this.#db
      .select({ taskId: taskComments.taskId })
      .from(taskComments)
      .where(
        and(
          eq(taskComments.id, commentId),
          sql`${taskComments.familyId} = (SELECT family_id FROM members WHERE id = ${memberId})`,
        ),
      )
      .get()?.taskId;
  }
}
