import type { Purchase, PurchaseStatus } from "../domain/reward-purchase.ts";
import type { RewardRepository } from "../ports/reward-repository.ts";
import type { Actor } from "./actor.ts";

/**
 * Purchases newest first (docs/tasks/spec.md, Rewards): a Child's own; a Parent's list holds every
 * member's, a removed member's decided ones too, as history. A removed member's waiting purchases
 * are left out, as nobody decides them any more.
 */
export class ListPurchases {
  readonly #rewards: RewardRepository;

  constructor(rewards: RewardRepository) {
    this.#rewards = rewards;
  }

  execute(actor: Actor, status?: PurchaseStatus): Purchase[] {
    return this.#rewards.listPurchases(actor.familyId, {
      ...(actor.role === "parent" ? {} : { memberId: actor.memberId }),
      ...(status === undefined ? {} : { status }),
    });
  }
}
