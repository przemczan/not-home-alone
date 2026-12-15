import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { TaskPointsEntry } from "../../domain/task-points.ts";
import type { TaskPoints } from "../../ports/task-points.ts";
import { taskPointsEntries } from "./schema.ts";

/**
 * Writes a task's entries into the points history rewards reads, and sums them back. Every query
 * filters by `family_id`, so no call reads or changes another family's rows.
 */
export class SqliteTaskPoints implements TaskPoints {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  /** A task's entry has no reason and no purchase, which the table's CHECKs hold it to. */
  add(entry: TaskPointsEntry): void {
    this.#db
      .insert(taskPointsEntries)
      .values({ ...entry, reason: null, purchaseId: null })
      .run();
  }

  addedFor(familyId: string, taskId: string): number {
    const row = this.#db
      .select({ added: sql<number>`coalesce(sum(${taskPointsEntries.amount}), 0)` })
      .from(taskPointsEntries)
      .where(and(eq(taskPointsEntries.familyId, familyId), eq(taskPointsEntries.taskId, taskId)))
      .get();
    return row?.added ?? 0;
  }

  addedForEach(familyId: string, taskIds: readonly string[]): ReadonlyMap<string, number> {
    if (taskIds.length === 0) return new Map();
    const rows = this.#db
      .select({
        taskId: taskPointsEntries.taskId,
        added: sql<number>`sum(${taskPointsEntries.amount})`,
      })
      .from(taskPointsEntries)
      .where(
        and(
          eq(taskPointsEntries.familyId, familyId),
          inArray(taskPointsEntries.taskId, [...taskIds]),
        ),
      )
      .groupBy(taskPointsEntries.taskId)
      .all();
    return new Map(
      rows.flatMap((row) => (row.taskId === null ? [] : [[row.taskId, row.added] as const])),
    );
  }
}
