import { RewardNotFound } from "../domain/errors.ts";
import { changeReward, sameReward, type Reward, type RewardChange } from "../domain/reward.ts";
import { mayManageRewards } from "../domain/rewards-permissions.ts";
import type { Actor } from "./actor.ts";
import { requireAllowed } from "./allowed.ts";
import type { RewardsWriting } from "./writing.ts";

/**
 * A Parent edits a reward, or switches it off or on (docs/rewards/spec.md). Purchases already
 * made keep the name, cost and emoji they had. A change that leaves the reward as it was writes and
 * sends nothing.
 */
export class ChangeReward {
  readonly #writing: RewardsWriting;

  constructor(writing: RewardsWriting) {
    this.#writing = writing;
  }

  /**
   * Throws `RewardsActionNotAllowed` for a Child, `RewardNotFound` for a reward not in the family, and
   * `InvalidReward` for a name, description or cost the rules refuse.
   */
  execute(actor: Actor, rewardId: string, change: RewardChange): Reward {
    const { rewards, transactions, changes } = this.#writing;
    requireAllowed(mayManageRewards(actor));
    const { reward, changed } = transactions.run(() => {
      const found = rewards.findReward(actor.familyId, rewardId);
      if (found === undefined) throw new RewardNotFound();
      const after = changeReward(found, change);
      if (sameReward(found, after)) return { reward: found, changed: false };
      rewards.saveReward(after);
      return { reward: after, changed: true };
    });
    if (changed) changes.rewardChanged(reward.id);
    return reward;
  }
}
