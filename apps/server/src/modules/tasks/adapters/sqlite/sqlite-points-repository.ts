import { and, desc, eq, lt, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { PointsEntry } from "../../domain/points.ts";
import type { PointsPosition, PointsRepository } from "../../ports/points-repository.ts";
import { taskPointsEntries } from "./schema.ts";

type EntryRow = typeof taskPointsEntries.$inferSelect;

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqlitePointsRepository implements PointsRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  add(entry: PointsEntry): void {
    this.#db.insert(taskPointsEntries).values(entry).run();
  }

  total(familyId: string, memberId: string): number {
    const row = this.#db
      .select({ total: sql<number>`coalesce(sum(${taskPointsEntries.amount}), 0)` })
      .from(taskPointsEntries)
      .where(
        and(eq(taskPointsEntries.familyId, familyId), eq(taskPointsEntries.memberId, memberId)),
      )
      .get();
    return row?.total ?? 0;
  }

  totals(familyId: string): ReadonlyMap<string, number> {
    const rows = this.#db
      .select({
        memberId: taskPointsEntries.memberId,
        total: sql<number>`sum(${taskPointsEntries.amount})`,
      })
      .from(taskPointsEntries)
      .where(eq(taskPointsEntries.familyId, familyId))
      .groupBy(taskPointsEntries.memberId)
      .all();
    return new Map(rows.map((row) => [row.memberId, row.total]));
  }

  history(
    familyId: string,
    memberId: string,
    after: PointsPosition | undefined,
    limit: number,
  ): PointsEntry[] {
    const conditions = [
      eq(taskPointsEntries.familyId, familyId),
      eq(taskPointsEntries.memberId, memberId),
    ];
    if (after !== undefined) conditions.push(madeBefore(after));
    return this.#db
      .select()
      .from(taskPointsEntries)
      .where(and(...conditions))
      .orderBy(desc(taskPointsEntries.createdAt), desc(taskPointsEntries.id))
      .limit(limit)
      .all()
      .map(toEntry);
  }
}

function madeBefore(position: PointsPosition): SQL {
  const before = or(
    lt(taskPointsEntries.createdAt, position.createdAt),
    and(eq(taskPointsEntries.createdAt, position.createdAt), lt(taskPointsEntries.id, position.id)),
  );
  if (before === undefined) throw new Error("A cursor condition came out empty");
  return before;
}

/** The row as it is: its columns are the entry's fields, `kind` held to the domain's by its CHECK. */
function toEntry(row: EntryRow): PointsEntry {
  return row;
}
