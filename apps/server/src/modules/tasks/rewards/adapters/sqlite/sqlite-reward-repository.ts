import { and, asc, desc, eq, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "../../../../../platform/database/open.ts";
import type { Purchase, PurchaseDecision, PurchaseStatus } from "../../domain/reward-purchase.ts";
import type { Reward } from "../../domain/reward.ts";
import type { PurchaseFilter, RewardRepository } from "../../ports/reward-repository.ts";
import {
  taskPointsEntries,
  taskRewardPurchases,
  taskRewards,
} from "../../../adapters/sqlite/schema.ts";

type PurchaseRow = typeof taskRewardPurchases.$inferSelect;

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteRewardRepository implements RewardRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  listRewards(familyId: string, activeOnly: boolean): Reward[] {
    const conditions = [eq(taskRewards.familyId, familyId)];
    if (activeOnly) conditions.push(eq(taskRewards.active, true));
    return this.#db
      .select()
      .from(taskRewards)
      .where(and(...conditions))
      .orderBy(sql`${taskRewards.name} COLLATE NOCASE`, asc(taskRewards.id))
      .all();
  }

  findReward(familyId: string, rewardId: string): Reward | undefined {
    return this.#db
      .select()
      .from(taskRewards)
      .where(and(eq(taskRewards.familyId, familyId), eq(taskRewards.id, rewardId)))
      .get();
  }

  addReward(reward: Reward): void {
    this.#db.insert(taskRewards).values(reward).run();
  }

  saveReward(reward: Reward): void {
    const { id, familyId, name, description, cost, emoji, active } = reward;
    this.#db
      .update(taskRewards)
      .set({ name, description, cost, emoji, active })
      .where(and(eq(taskRewards.familyId, familyId), eq(taskRewards.id, id)))
      .run();
  }

  /** The foreign key sets its purchases' `reward_id` to null, so they stay. */
  deleteReward(familyId: string, rewardId: string): boolean {
    const result = this.#db
      .delete(taskRewards)
      .where(and(eq(taskRewards.familyId, familyId), eq(taskRewards.id, rewardId)))
      .run();
    return result.changes > 0;
  }

  findPurchase(familyId: string, purchaseId: string): Purchase | undefined {
    const row = this.#db
      .select()
      .from(taskRewardPurchases)
      .where(
        and(eq(taskRewardPurchases.familyId, familyId), eq(taskRewardPurchases.id, purchaseId)),
      )
      .get();
    return row === undefined ? undefined : toPurchase(row);
  }

  addPurchase(purchase: Purchase): void {
    this.#db.insert(taskRewardPurchases).values(toPurchaseRow(purchase)).run();
  }

  decidePurchase(
    familyId: string,
    purchaseId: string,
    status: "given" | "turned-down",
    decision: PurchaseDecision,
  ): boolean {
    const result = this.#db
      .update(taskRewardPurchases)
      .set({ status, decidedBy: decision.by, decidedAt: decision.at })
      .where(
        and(
          eq(taskRewardPurchases.familyId, familyId),
          eq(taskRewardPurchases.id, purchaseId),
          eq(taskRewardPurchases.status, "waiting"),
        ),
      )
      .run();
    return result.changes > 0;
  }

  listPurchases(familyId: string, filter: PurchaseFilter): Purchase[] {
    const conditions = [eq(taskRewardPurchases.familyId, familyId), notWaitingOfRemoved()];
    if (filter.memberId !== undefined) {
      conditions.push(eq(taskRewardPurchases.memberId, filter.memberId));
    }
    if (filter.status !== undefined) conditions.push(eq(taskRewardPurchases.status, filter.status));
    return this.#db
      .select()
      .from(taskRewardPurchases)
      .where(and(...conditions))
      .orderBy(desc(taskRewardPurchases.boughtAt), desc(taskRewardPurchases.id))
      .all()
      .map(toPurchase);
  }

  /**
   * The member's purchases still waiting, by id, read through `db`, the removal's transaction, so
   * the Parents' notifications of them can be taken back.
   */
  static waitingPurchaseIdsOf(db: Db, familyId: string, memberId: string): string[] {
    return db
      .select({ id: taskRewardPurchases.id })
      .from(taskRewardPurchases)
      .where(
        and(
          eq(taskRewardPurchases.familyId, familyId),
          eq(taskRewardPurchases.memberId, memberId),
          eq(taskRewardPurchases.status, "waiting"),
        ),
      )
      .all()
      .map((row) => row.id);
  }

  /**
   * The purchase's buyer, if the purchase is of the member's own family. Asked by notification
   * delivery, which names the member but not the family, so the family is the member's own.
   */
  buyerOf(purchaseId: string, memberId: string): string | undefined {
    return this.#db
      .select({ memberId: taskRewardPurchases.memberId })
      .from(taskRewardPurchases)
      .where(
        and(
          eq(taskRewardPurchases.id, purchaseId),
          sql`${taskRewardPurchases.familyId} = (SELECT family_id FROM members WHERE id = ${memberId})`,
        ),
      )
      .get()?.memberId;
  }
}

/**
 * Deletes every points entry, purchase and reward of the family through `db`, the platform's open
 * transaction, each before what it points at: entries at purchases, purchases at rewards. The task
 * entries go too, as the points history is rewards' (docs/rewards/spec.md); tasks stay.
 */
export function deleteRewardsData(db: Db, familyId: string): void {
  db.delete(taskPointsEntries).where(eq(taskPointsEntries.familyId, familyId)).run();
  db.delete(taskRewardPurchases).where(eq(taskRewardPurchases.familyId, familyId)).run();
  db.delete(taskRewards).where(eq(taskRewards.familyId, familyId)).run();
}

/** Decided, or waiting by a member still in the family: nobody decides a removed member's. */
function notWaitingOfRemoved(): SQL {
  const kept = or(
    sql`${taskRewardPurchases.status} <> 'waiting'`,
    // Accounts' `members` row stays, marked removed, so its purchases keep naming the buyer.
    sql`(SELECT removed_at FROM members WHERE id = ${taskRewardPurchases.memberId}) IS NULL`,
  );
  if (kept === undefined) throw new Error("A purchase condition came out empty");
  return kept;
}

function toPurchase(row: PurchaseRow): Purchase {
  const { decidedBy, decidedAt, status, ...rest } = row;
  // The table's CHECK keeps who decided and when both null or both set, and null only while waiting.
  return {
    ...rest,
    status: status satisfies PurchaseStatus,
    decision: decidedBy === null || decidedAt === null ? null : { by: decidedBy, at: decidedAt },
  };
}

function toPurchaseRow(purchase: Purchase): PurchaseRow {
  const { decision, ...rest } = purchase;
  return { ...rest, decidedBy: decision?.by ?? null, decidedAt: decision?.at ?? null };
}
