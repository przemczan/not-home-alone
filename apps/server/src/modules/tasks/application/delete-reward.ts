import { RewardNotFound } from "../domain/errors.ts";
import { mayManageRewards } from "../domain/task-permissions.ts";
import type { Actor } from "./actor.ts";
import { requireAllowed } from "./visible-task.ts";
import type { TaskWriting } from "./writing.ts";

/**
 * A Parent deletes a reward (docs/tasks/spec.md, Rewards). Its purchases stay with the name and
 * cost they had, and one still waiting may still be given or turned down.
 */
export class DeleteReward {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /** Throws `TaskActionNotAllowed` for a Child, and `RewardNotFound` for a reward not in the family. */
  execute(actor: Actor, rewardId: string): void {
    const { rewards, transactions, changes } = this.#writing;
    requireAllowed(mayManageRewards(actor));
    transactions.run(() => {
      if (!rewards.deleteReward(actor.familyId, rewardId)) throw new RewardNotFound();
    });
    changes.rewardChanged(rewardId);
  }
}
