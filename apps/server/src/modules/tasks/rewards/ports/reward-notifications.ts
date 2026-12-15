import type { Purchase } from "../domain/reward-purchase.ts";

/**
 * The notifications rewards sends and takes back. Called after the change has committed; the
 * application decides who gets one, the adapter only sends it.
 */
export interface RewardNotifications {
  /** Tells each of `parentIds` that a Child bought a reward and the purchase waits for them. */
  rewardPurchaseWaiting(purchase: Purchase, parentIds: readonly string[]): Promise<void>;
  /** Tells the buyer that a Parent gave their purchase. */
  purchaseGiven(purchase: Purchase): Promise<void>;
  /** Tells the buyer that a Parent turned their purchase down and the points came back. */
  purchaseTurnedDown(purchase: Purchase): Promise<void>;
  /** Takes back every Parent's notification that the purchase waits, once it is decided or its buyer removed. */
  purchaseWaitingTakenBack(purchaseId: string): void;
}
