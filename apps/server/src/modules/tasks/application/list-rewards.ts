import type { Reward } from "../domain/reward.ts";
import { mayManageRewards } from "../domain/task-permissions.ts";
import type { RewardRepository } from "../ports/reward-repository.ts";
import type { Actor } from "./actor.ts";

/**
 * The family's rewards by name (docs/tasks/spec.md, Rewards): the active ones, which every member
 * with view buys; a Parent's list has the switched-off ones too, to switch back on.
 */
export class ListRewards {
  readonly #rewards: RewardRepository;

  constructor(rewards: RewardRepository) {
    this.#rewards = rewards;
  }

  execute(actor: Actor): Reward[] {
    return this.#rewards.listRewards(actor.familyId, !mayManageRewards(actor));
  }
}
