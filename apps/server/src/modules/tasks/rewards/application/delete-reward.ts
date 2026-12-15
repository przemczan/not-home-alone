import { RewardNotFound } from "../domain/errors.ts";
import { mayManageRewards } from "../domain/rewards-permissions.ts";
import type { Actor } from "./actor.ts";
import { requireAllowed } from "./allowed.ts";
import type { RewardsWriting } from "./writing.ts";

/**
 * A Parent deletes a reward (docs/rewards/spec.md). Its purchases stay with the name and
 * cost they had, and one still waiting may still be given or turned down.
 */
export class DeleteReward {
  readonly #writing: RewardsWriting;

  constructor(writing: RewardsWriting) {
    this.#writing = writing;
  }

  /** Throws `RewardsActionNotAllowed` for a Child, and `RewardNotFound` for a reward not in the family. */
  execute(actor: Actor, rewardId: string): void {
    const { rewards, transactions, changes } = this.#writing;
    requireAllowed(mayManageRewards(actor));
    transactions.run(() => {
      if (!rewards.deleteReward(actor.familyId, rewardId)) throw new RewardNotFound();
    });
    changes.rewardChanged(rewardId);
  }
}
