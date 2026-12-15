import { and, desc, eq, lt, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "../../../../../platform/database/open.ts";
import type { PointsEntry } from "../../domain/points.ts";
import type { PointsPosition, PointsRepository } from "../../ports/points-repository.ts";
import { taskPointsEntries, taskRewardPurchases } from "../../../adapters/sqlite/schema.ts";

type EntryRow = typeof taskPointsEntries.$inferSelect;

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqlitePointsRepository implements PointsRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  /** The entry's reward name is its purchase's, so only the purchase's id is stored. */
  add(entry: PointsEntry): void {
    const { rewardName: _rewardName, ...row } = entry;
    this.#db.insert(taskPointsEntries).values(row).run();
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
      .select({ entry: taskPointsEntries, rewardName: taskRewardPurchases.rewardName })
      .from(taskPointsEntries)
      .leftJoin(
        taskRewardPurchases,
        and(
          eq(taskRewardPurchases.familyId, taskPointsEntries.familyId),
          eq(taskRewardPurchases.id, taskPointsEntries.purchaseId),
        ),
      )
      .where(and(...conditions))
      .orderBy(desc(taskPointsEntries.createdAt), desc(taskPointsEntries.id))
      .limit(limit)
      .all()
      .map((row) => toEntry(row.entry, row.rewardName));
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

/**
 * The row with its purchase's reward name: its columns are the entry's other fields, `kind` held
 * to the domain's by its CHECK.
 */
function toEntry(row: EntryRow, rewardName: string | null): PointsEntry {
  return { ...row, rewardName };
}
