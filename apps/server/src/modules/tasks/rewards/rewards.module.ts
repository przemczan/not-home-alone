import { REWARDS_MODULE_KEY, rewardsEvents, TASKS_MODULE_KEY } from "@nothomealone/contracts";
import {
  noFilesToRemove,
  type ModuleDefinition,
  type ModuleNotificationType,
  type ModulePlatform,
} from "../../../platform/modules/index.ts";
import { SqliteTransactionRunner } from "../adapters/sqlite/sqlite-transaction-runner.ts";
import { rewardsRouteHandlers } from "./adapters/http/rewards-handlers.ts";
import { LiveRewardChanges } from "./adapters/live-updates/live-reward-changes.ts";
import {
  PlatformRewardNotifications,
  PURCHASE_GIVEN,
  PURCHASE_TURNED_DOWN,
  REWARD_PURCHASE_WAITING,
} from "./adapters/notifications/reward-notifications.ts";
import { SqlitePointsRepository } from "./adapters/sqlite/sqlite-points-repository.ts";
import {
  deleteRewardsData,
  SqliteRewardRepository,
} from "./adapters/sqlite/sqlite-reward-repository.ts";
import { AdjustPoints } from "./application/adjust-points.ts";
import { BuyReward } from "./application/buy-reward.ts";
import { ChangeReward } from "./application/change-reward.ts";
import { CreateReward } from "./application/create-reward.ts";
import { DeleteReward } from "./application/delete-reward.ts";
import { GetPointsHistory } from "./application/get-points-history.ts";
import { GivePurchase } from "./application/give-purchase.ts";
import { ListPointsTotals } from "./application/list-points-totals.ts";
import { ListPurchases } from "./application/list-purchases.ts";
import { ListRewards } from "./application/list-rewards.ts";
import { TurnDownPurchase } from "./application/turn-down-purchase.ts";
import type { RewardsWriting } from "./application/writing.ts";
import type { Members } from "./ports/members.ts";

/**
 * The composition root of rewards: points totals, the points history and changes by hand, rewards
 * and their purchases (docs/rewards/spec.md). It requires tasks, whose folder it shares and whose
 * tables it reads, as tasks writes the points a task adds in its own transaction; tasks never
 * imports it. Switching it off deletes nothing, so it declares no `accessLost`: switched back on,
 * everything is as it was.
 */
export function createRewardsModule(platform: ModulePlatform): ModuleDefinition {
  const points = new SqlitePointsRepository(platform.database.db);
  const rewards = new SqliteRewardRepository(platform.database.db);
  const members: Members = {
    find: (memberId) => platform.members.find(memberId),
    list: () => platform.members.list(),
    parents: () => platform.members.parents(),
    permissionOf: (member) => platform.members.permissionFor(member, REWARDS_MODULE_KEY),
  };
  const notifications = new PlatformRewardNotifications(platform.notifications, platform.members);
  const writing: RewardsWriting = {
    points,
    rewards,
    transactions: new SqliteTransactionRunner(platform.database.sqlite),
    changes: new LiveRewardChanges(platform.liveEvents, members),
    notifications,
    members,
    clock: platform.clock,
  };

  /**
   * A notification type of a purchase, its item the purchase's id, its texts under
   * `notifications.<keyName>` of the module's translations. Each shows only to a member who sees
   * the purchase: its buyer, or a Parent.
   */
  function purchaseNotificationType(name: string, keyName: string): ModuleNotificationType {
    return {
      name,
      titleKey: `notifications.${keyName}.title`,
      bodyKey: `notifications.${keyName}.body`,
      settingsLabelKey: `notifications.${keyName}.settingsLabel`,
      audience: "members",
      itemVisibleTo: (purchaseId, member) => {
        const buyerId = rewards.buyerOf(purchaseId, member.memberId);
        return buyerId !== undefined && (buyerId === member.memberId || member.role === "parent");
      },
    };
  }

  return {
    key: REWARDS_MODULE_KEY,
    nameKey: "name",
    // Points are earned only by doing tasks (docs/modules/decisions/0016-required-modules.md).
    requires: [TASKS_MODULE_KEY],
    // As tasks': a Parent starts with edit, a Child with view
    // (docs/accounts-and-access/decisions/0017-role-defaults-per-module.md).
    roleDefaults: { parent: "edit", child: "view" },
    routes: rewardsRouteHandlers(
      {
        listPointsTotals: new ListPointsTotals(points, members),
        getPointsHistory: new GetPointsHistory(points),
        adjustPoints: new AdjustPoints(writing),
        listRewards: new ListRewards(rewards),
        createReward: new CreateReward(writing),
        changeReward: new ChangeReward(writing),
        deleteReward: new DeleteReward(writing),
        buyReward: new BuyReward(writing),
        listPurchases: new ListPurchases(rewards),
        givePurchase: new GivePurchase(writing),
        turnDownPurchase: new TurnDownPurchase(writing),
      },
      members,
    ),
    eventTypes: rewardsEvents,
    notificationTypes: [
      purchaseNotificationType(REWARD_PURCHASE_WAITING, "rewardPurchaseWaiting"),
      purchaseNotificationType(PURCHASE_GIVEN, "purchaseGiven"),
      purchaseNotificationType(PURCHASE_TURNED_DOWN, "purchaseTurnedDown"),
    ],
    // A removed member's points entries stay, so a Parent still reads their history, and so do
    // their purchases; a waiting one leaves the Parents' list, and its notifications go with it
    // (docs/rewards/spec.md, Rewards and purchases).
    memberRemoved: ({ tx, familyId, memberId }) => {
      const waiting = SqliteRewardRepository.waitingPurchaseIdsOf(tx, familyId, memberId);
      for (const purchaseId of waiting) notifications.purchaseWaitingTakenBack(purchaseId);
      return noFilesToRemove;
    },
    deleteData: ({ tx, familyId }) => {
      deleteRewardsData(tx, familyId);
      return noFilesToRemove;
    },
  };
}
