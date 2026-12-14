import { randomUUID } from "node:crypto";
import { newReward, type Reward, type RewardDraft } from "../domain/reward.ts";
import { mayManageRewards } from "../domain/task-permissions.ts";
import type { Actor } from "./actor.ts";
import { requireAllowed } from "./visible-task.ts";
import type { TaskWriting } from "./writing.ts";

/** A Parent makes a reward, active, which every member with view sees at once (docs/tasks/spec.md, Rewards). */
export class CreateReward {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /** Throws `TaskActionNotAllowed` for a Child, and `InvalidReward` for a name, description or cost the rules refuse. */
  execute(actor: Actor, draft: RewardDraft): Reward {
    const { rewards, transactions, changes, clock } = this.#writing;
    requireAllowed(mayManageRewards(actor));
    const reward = newReward(
      draft,
      { id: randomUUID(), familyId: actor.familyId, createdBy: actor.memberId },
      clock.now(),
    );
    transactions.run(() => {
      rewards.addReward(reward);
    });
    changes.rewardChanged(reward.id);
    return reward;
  }
}
