/**
 * Tells open screens what changed, by ids only, so they fetch what they show again. Called after
 * the change has committed, never for a change that didn't happen.
 */
export interface RewardChanges {
  /** An entry changed the member's points: they and every Parent see them. */
  pointsChanged(memberId: string): void;
  /** A reward was made, changed or deleted: every member with view refetches the rewards. */
  rewardChanged(rewardId: string): void;
  /** A purchase was made, given or turned down: its buyer and every Parent see it. */
  purchaseChanged(purchaseId: string, memberId: string): void;
}
