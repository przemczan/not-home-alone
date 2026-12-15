import { randomUUID } from "node:crypto";
import { RewardNotFound } from "../domain/errors.ts";
import { buyReward, rewardBoughtEntry, type Purchase } from "../domain/reward-purchase.ts";
import { mayBuyReward } from "../domain/rewards-permissions.ts";
import type { Actor } from "./actor.ts";
import { requireAllowed } from "./allowed.ts";
import type { RewardsWriting } from "./writing.ts";

/**
 * A member buys an active reward they can afford: a `reward-bought` entry takes its cost from their
 * total at once (docs/rewards/spec.md). The total is read and the entry added in one
 * transaction, which SQLite runs immediate, so two purchases at once can't both spend the same
 * points. A Child's purchase waits for a Parent, and every Parent is told; a Parent's is given at
 * once and tells nobody.
 */
export class BuyReward {
  readonly #writing: RewardsWriting;

  constructor(writing: RewardsWriting) {
    this.#writing = writing;
  }

  /**
   * Throws `RewardNotFound` for a reward not in the family, `RewardSwitchedOff` for a switched-off
   * one, and `NotEnoughPoints` for one costing more than the member's total.
   */
  async execute(actor: Actor, rewardId: string): Promise<Purchase> {
    const { rewards, points, transactions, changes, notifications, members, clock } = this.#writing;
    requireAllowed(mayBuyReward(actor));
    const purchase = transactions.run(() => {
      const reward = rewards.findReward(actor.familyId, rewardId);
      if (reward === undefined) throw new RewardNotFound();
      const total = points.total(actor.familyId, actor.memberId);
      const bought = buyReward(
        reward,
        { memberId: actor.memberId, role: actor.role },
        total,
        randomUUID(),
        clock.now(),
      );
      rewards.addPurchase(bought);
      points.add(rewardBoughtEntry(bought, randomUUID()));
      return bought;
    });
    changes.purchaseChanged(purchase.id, purchase.memberId);
    changes.pointsChanged(purchase.memberId);
    if (purchase.status === "waiting") {
      const parentIds = members.parents().map((parent) => parent.memberId);
      await notifications.rewardPurchaseWaiting(purchase, parentIds);
    }
    return purchase;
  }
}
