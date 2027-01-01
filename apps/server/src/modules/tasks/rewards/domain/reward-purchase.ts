import { NotEnoughPoints, PurchaseAlreadyDecided, RewardSwitchedOff } from "./errors.ts";
import type { PointsEntry } from "./points.ts";
import type { Reward } from "./reward.ts";

/** A Child's purchase waits for a Parent; it ends given or turned down (docs/rewards/spec.md). */
export type PurchaseStatus = "waiting" | "given" | "turned-down";

/** Who gave a purchase or turned it down, and when. */
export interface PurchaseDecision {
  readonly by: string;
  readonly at: Date;
}

/**
 * A reward a member bought. It keeps the reward's name, cost and emoji from when it was
 * bought, so an edit or a delete of the reward never changes it; `rewardId` is null once the reward is deleted.
 */
export interface Purchase {
  readonly id: string;
  readonly familyId: string;
  readonly rewardId: string | null;
  readonly rewardName: string;
  /** Null for none. */
  readonly rewardEmoji: string | null;
  /** The points it cost, taken from the buyer, and given back if it is turned down. */
  readonly points: number;
  /** The member who bought it. */
  readonly memberId: string;
  readonly status: PurchaseStatus;
  readonly boughtAt: Date;
  /** Null while it waits. */
  readonly decision: PurchaseDecision | null;
}

/** The member buying a reward, as the rules need them. */
export interface Buyer {
  readonly memberId: string;
  readonly role: "parent" | "child";
}

/**
 * The purchase of the reward by the buyer, whose points total is `total`. A switched-off reward
 * is `RewardSwitchedOff`; one costing more than the total, which may be below 0, is
 * `NotEnoughPoints`. A Parent's purchase is given at once, the Parent deciding it; a Child's waits.
 */
export function buyReward(
  reward: Reward,
  buyer: Buyer,
  total: number,
  id: string,
  at: Date,
): Purchase {
  if (!reward.active) throw new RewardSwitchedOff();
  if (total < reward.cost) throw new NotEnoughPoints();
  const givenAtOnce = buyer.role === "parent";
  return {
    id,
    familyId: reward.familyId,
    rewardId: reward.id,
    rewardName: reward.name,
    rewardEmoji: reward.emoji,
    points: reward.cost,
    memberId: buyer.memberId,
    status: givenAtOnce ? "given" : "waiting",
    boughtAt: at,
    decision: givenAtOnce ? { by: buyer.memberId, at } : null,
  };
}

/** The waiting purchase, given by the Parent; any other is `PurchaseAlreadyDecided`. */
export function givePurchase(purchase: Purchase, parentId: string, at: Date): Purchase {
  return decide(purchase, "given", parentId, at);
}

/**
 * The waiting purchase, turned down by the Parent; any other is `PurchaseAlreadyDecided`. Its
 * points go back with `rewardRefundedEntry`.
 */
export function turnDownPurchase(purchase: Purchase, parentId: string, at: Date): Purchase {
  return decide(purchase, "turned-down", parentId, at);
}

/** The entry taking the purchase's points from the buyer, as they buy it. */
export function rewardBoughtEntry(purchase: Purchase, entryId: string): PointsEntry {
  return purchaseEntry(
    purchase,
    "reward-bought",
    -purchase.points,
    purchase.memberId,
    entryId,
    purchase.boughtAt,
  );
}

/** The entry giving the buyer back exactly the points the purchase took, as a Parent turns it down. */
export function rewardRefundedEntry(
  purchase: Purchase,
  parentId: string,
  entryId: string,
  at: Date,
): PointsEntry {
  return purchaseEntry(purchase, "reward-refunded", purchase.points, parentId, entryId, at);
}

function decide(
  purchase: Purchase,
  status: "given" | "turned-down",
  parentId: string,
  at: Date,
): Purchase {
  if (purchase.status !== "waiting") throw new PurchaseAlreadyDecided();
  return { ...purchase, status, decision: { by: parentId, at } };
}

function purchaseEntry(
  purchase: Purchase,
  kind: "reward-bought" | "reward-refunded",
  amount: number,
  byMemberId: string,
  id: string,
  at: Date,
): PointsEntry {
  return {
    id,
    familyId: purchase.familyId,
    memberId: purchase.memberId,
    kind,
    amount,
    reason: null,
    taskId: null,
    taskTitle: null,
    purchaseId: purchase.id,
    rewardName: purchase.rewardName,
    byMemberId,
    createdAt: at,
  };
}
