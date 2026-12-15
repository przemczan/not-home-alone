import { REWARDS_MODULE_KEY } from "@nothomealone/contracts";
import type { ModuleMembers, ModulePlatform } from "../../../../../platform/modules/index.ts";
import type { Purchase } from "../../domain/reward-purchase.ts";
import type { RewardNotifications } from "../../ports/reward-notifications.ts";

// The notification types' names, `rewards.<name>` in full, as rewards.module.ts declares them.
export const REWARD_PURCHASE_WAITING = "reward-purchase-waiting";
export const PURCHASE_GIVEN = "purchase-given";
export const PURCHASE_TURNED_DOWN = "purchase-turned-down";

/** The app's path of the rewards and purchases, which every notification of a purchase opens. */
export const REWARDS_PATH = "/rewards";

/**
 * Sends rewards' notifications through the platform's notifications port, each opening the rewards
 * with the purchase's id as its item (docs/rewards/spec.md, Notifications):
 * `reward-purchase-waiting` with the buyer's name, the reward's name and the points,
 * `purchase-given` with the reward's name and `purchase-turned-down` with the points given back.
 * The bodies with points are plural, so they get `count` besides `points`.
 */
export class PlatformRewardNotifications implements RewardNotifications {
  readonly #notifications: ModulePlatform["notifications"];
  readonly #members: Pick<ModuleMembers, "find" | "parents">;

  constructor(
    notifications: ModulePlatform["notifications"],
    members: Pick<ModuleMembers, "find" | "parents">,
  ) {
    this.#notifications = notifications;
    this.#members = members;
  }

  async rewardPurchaseWaiting(purchase: Purchase, parentIds: readonly string[]): Promise<void> {
    if (parentIds.length === 0) return;
    await this.#notify(REWARD_PURCHASE_WAITING, purchase.id, parentIds, {
      memberName: this.#members.find(purchase.memberId)?.displayName ?? "",
      rewardName: purchase.rewardName,
      points: purchase.points,
      count: purchase.points,
    });
  }

  async purchaseGiven(purchase: Purchase): Promise<void> {
    await this.#notify(PURCHASE_GIVEN, purchase.id, [purchase.memberId], {
      rewardName: purchase.rewardName,
    });
  }

  async purchaseTurnedDown(purchase: Purchase): Promise<void> {
    await this.#notify(PURCHASE_TURNED_DOWN, purchase.id, [purchase.memberId], {
      rewardName: purchase.rewardName,
      points: purchase.points,
      count: purchase.points,
    });
  }

  /**
   * Withdraws by item, so only the Parents' are taken: the buyer's own notification of the same
   * purchase, that it was given or turned down, stays.
   */
  purchaseWaitingTakenBack(purchaseId: string): void {
    const parentIds = this.#members.parents().map((parent) => parent.memberId);
    if (parentIds.length === 0) return;
    this.#notifications.withdraw({
      moduleKey: REWARDS_MODULE_KEY,
      itemId: purchaseId,
      memberIds: parentIds,
    });
  }

  async #notify(
    name: string,
    purchaseId: string,
    memberIds: readonly string[],
    params: Record<string, string | number>,
  ): Promise<void> {
    await this.#notifications.notify({
      type: `${REWARDS_MODULE_KEY}.${name}`,
      recipients: { kind: "members", memberIds: [...memberIds] },
      itemId: purchaseId,
      params,
      link: REWARDS_PATH,
    });
  }
}
