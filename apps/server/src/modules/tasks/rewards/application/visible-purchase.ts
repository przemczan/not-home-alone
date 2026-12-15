import { PurchaseNotFound } from "../domain/errors.ts";
import type { Purchase } from "../domain/reward-purchase.ts";
import { mayReadPurchaseOf } from "../domain/rewards-permissions.ts";
import type { RewardRepository } from "../ports/reward-repository.ts";
import type { Actor } from "./actor.ts";

/**
 * The purchase, if the actor sees it. Throws `PurchaseNotFound` for a purchase of another family
 * and for another member's, to a Child, alike, so neither tells that it exists.
 */
export function visiblePurchase(
  rewards: RewardRepository,
  actor: Actor,
  purchaseId: string,
): Purchase {
  const purchase = rewards.findPurchase(actor.familyId, purchaseId);
  if (purchase === undefined || !mayReadPurchaseOf(actor, purchase.memberId)) {
    throw new PurchaseNotFound();
  }
  return purchase;
}
