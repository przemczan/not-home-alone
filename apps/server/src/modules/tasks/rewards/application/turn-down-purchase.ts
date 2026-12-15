import { randomUUID } from "node:crypto";
import { PurchaseAlreadyDecided } from "../domain/errors.ts";
import { rewardRefundedEntry, turnDownPurchase, type Purchase } from "../domain/reward-purchase.ts";
import { mayDecidePurchase } from "../domain/rewards-permissions.ts";
import type { Actor } from "./actor.ts";
import { visiblePurchase } from "./visible-purchase.ts";
import { requireAllowed } from "./allowed.ts";
import type { RewardsWriting } from "./writing.ts";

/**
 * A Parent turns a waiting purchase down, with no reason needed (docs/rewards/spec.md): a
 * `reward-refunded` entry gives back exactly the points the purchase took, in the same
 * transaction, whatever the reward costs now. Its buyer is told, and the Parents' notifications
 * that it waits are taken back.
 */
export class TurnDownPurchase {
  readonly #writing: RewardsWriting;

  constructor(writing: RewardsWriting) {
    this.#writing = writing;
  }

  /**
   * Throws `PurchaseNotFound` for a purchase the actor doesn't see, `RewardsActionNotAllowed` for a
   * Child, and `PurchaseAlreadyDecided` for one given or turned down already, such as by another
   * Parent first.
   */
  async execute(actor: Actor, purchaseId: string): Promise<Purchase> {
    const { rewards, points, transactions, changes, notifications, clock } = this.#writing;
    const purchase = transactions.run(() => {
      const found = visiblePurchase(rewards, actor, purchaseId);
      requireAllowed(mayDecidePurchase(actor));
      const at = clock.now();
      const turnedDown = turnDownPurchase(found, actor.memberId, at);
      // Guards the rule in SQL too: only a purchase still waiting is decided.
      const decision = { by: actor.memberId, at };
      if (!rewards.decidePurchase(actor.familyId, turnedDown.id, "turned-down", decision)) {
        throw new PurchaseAlreadyDecided();
      }
      points.add(rewardRefundedEntry(turnedDown, actor.memberId, randomUUID(), at));
      return turnedDown;
    });
    changes.purchaseChanged(purchase.id, purchase.memberId);
    changes.pointsChanged(purchase.memberId);
    if (purchase.memberId !== actor.memberId) await notifications.purchaseTurnedDown(purchase);
    notifications.purchaseWaitingTakenBack(purchase.id);
    return purchase;
  }
}
