import type { Purchase, PurchaseDecision, PurchaseStatus } from "../domain/reward-purchase.ts";
import type { Reward } from "../domain/reward.ts";

/** Which purchases a list reads. */
export interface PurchaseFilter {
  /** Only this member's; every member's when left out. */
  readonly memberId?: string;
  readonly status?: PurchaseStatus;
}

/**
 * The family's rewards and the purchases of them (docs/tasks/spec.md, Rewards); every call names
 * the family it reads or changes.
 */
export interface RewardRepository {
  /** The family's rewards by name, the switched-off ones too unless `activeOnly`. */
  listRewards(familyId: string, activeOnly: boolean): Reward[];
  findReward(familyId: string, rewardId: string): Reward | undefined;
  addReward(reward: Reward): void;
  saveReward(reward: Reward): void;
  /** Deletes the reward; its purchases stay, their `rewardId` set to null. False when there was none. */
  deleteReward(familyId: string, rewardId: string): boolean;

  findPurchase(familyId: string, purchaseId: string): Purchase | undefined;
  addPurchase(purchase: Purchase): void;
  /**
   * Gives the purchase or turns it down, only while it is still `waiting`. False when it no longer
   * is, so two Parents deciding at once can't both decide it.
   */
  decidePurchase(
    familyId: string,
    purchaseId: string,
    status: "given" | "turned-down",
    decision: PurchaseDecision,
  ): boolean;
  /**
   * The purchases, newest first. Waiting purchases of removed members are left out, as nobody
   * decides them any more; their decided ones stay as history.
   */
  listPurchases(familyId: string, filter: PurchaseFilter): Purchase[];
}
