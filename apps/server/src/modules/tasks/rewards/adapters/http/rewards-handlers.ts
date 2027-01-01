import {
  problemTypes,
  rewardsRoutes,
  type PointsEntry as PointsEntryBody,
  type Purchase as PurchaseBody,
  type Reward as RewardBody,
} from "@nothomealone/contracts";
import { HttpProblem } from "../../../../../platform/http/problems.ts";
import type { RequestContext } from "../../../../../platform/http/request-context.ts";
import { moduleRoute, type ModuleRoute } from "../../../../../platform/modules/index.ts";
import { actorOf, type Actor } from "../../application/actor.ts";
import type { AdjustPoints } from "../../application/adjust-points.ts";
import type { BuyReward } from "../../application/buy-reward.ts";
import type { ChangeReward } from "../../application/change-reward.ts";
import type { CreateReward } from "../../application/create-reward.ts";
import type { DeleteReward } from "../../application/delete-reward.ts";
import type { GetPointsHistory } from "../../application/get-points-history.ts";
import type { GivePurchase } from "../../application/give-purchase.ts";
import type { ListPointsTotals } from "../../application/list-points-totals.ts";
import type { ListPurchases } from "../../application/list-purchases.ts";
import type { ListRewards } from "../../application/list-rewards.ts";
import type { TurnDownPurchase } from "../../application/turn-down-purchase.ts";
import type { PointsEntry } from "../../domain/points.ts";
import type { Purchase } from "../../domain/reward-purchase.ts";
import type { Reward } from "../../domain/reward.ts";
import type { Caller, Members } from "../../ports/members.ts";
import { answeringProblems } from "./problems.ts";

export interface RewardsServices {
  readonly listPointsTotals: ListPointsTotals;
  readonly getPointsHistory: GetPointsHistory;
  readonly adjustPoints: AdjustPoints;
  readonly listRewards: ListRewards;
  readonly createReward: CreateReward;
  readonly changeReward: ChangeReward;
  readonly deleteReward: DeleteReward;
  readonly buyReward: BuyReward;
  readonly listPurchases: ListPurchases;
  readonly givePurchase: GivePurchase;
  readonly turnDownPurchase: TurnDownPurchase;
}

/** The module's eleven routes, each answered by its application service. */
export function rewardsRouteHandlers(
  services: RewardsServices,
  members: Pick<Members, "permissionOf">,
): ModuleRoute[] {
  const actor = (context: RequestContext): Actor => actorOf(callerOf(context), members);
  return [
    moduleRoute(rewardsRoutes.listPointsTotals, async (_request, context) =>
      answeringProblems(() => ({
        status: 200,
        body: { totals: services.listPointsTotals.execute(actor(context)) },
      })),
    ),
    moduleRoute(rewardsRoutes.getPointsHistory, async ({ params, query }, context) =>
      answeringProblems(() => {
        const page = services.getPointsHistory.execute(
          actor(context),
          params.memberId,
          query.cursor,
        );
        return {
          status: 200,
          body: { entries: page.entries.map(pointsEntryBody), nextCursor: page.nextCursor },
        };
      }),
    ),
    moduleRoute(rewardsRoutes.adjustPoints, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 201,
        body: pointsEntryBody(services.adjustPoints.execute(actor(context), params.memberId, body)),
      })),
    ),
    moduleRoute(rewardsRoutes.listRewards, async (_request, context) =>
      answeringProblems(() => ({
        status: 200,
        body: { rewards: services.listRewards.execute(actor(context)).map(rewardBody) },
      })),
    ),
    moduleRoute(rewardsRoutes.createReward, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 201,
        body: rewardBody(services.createReward.execute(actor(context), body)),
      })),
    ),
    moduleRoute(rewardsRoutes.changeReward, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: rewardBody(services.changeReward.execute(actor(context), params.rewardId, body)),
      })),
    ),
    moduleRoute(rewardsRoutes.deleteReward, async ({ params }, context) =>
      answeringProblems(() => {
        services.deleteReward.execute(actor(context), params.rewardId);
        return { status: 204 };
      }),
    ),
    moduleRoute(rewardsRoutes.buyReward, async ({ params }, context) =>
      answeringProblems(async () => ({
        status: 201,
        body: purchaseBody(await services.buyReward.execute(actor(context), params.rewardId)),
      })),
    ),
    moduleRoute(rewardsRoutes.listPurchases, async ({ query }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          purchases: services.listPurchases.execute(actor(context), query.status).map(purchaseBody),
        },
      })),
    ),
    moduleRoute(rewardsRoutes.givePurchase, async ({ params }, context) =>
      answeringProblems(async () => ({
        status: 200,
        body: purchaseBody(await services.givePurchase.execute(actor(context), params.purchaseId)),
      })),
    ),
    moduleRoute(rewardsRoutes.turnDownPurchase, async ({ params }, context) =>
      answeringProblems(async () => ({
        status: 200,
        body: purchaseBody(
          await services.turnDownPurchase.execute(actor(context), params.purchaseId),
        ),
      })),
    ),
  ];
}

/**
 * The signed-in member a module route answers. The module guard refuses a signed-out caller before
 * any handler runs; the check stays so a mistake there fails closed.
 */
function callerOf(context: RequestContext): Caller & { readonly familyId: string } {
  if (context.caller === null) throw new HttpProblem(401, problemTypes.signInRequired);
  const { familyId, memberId, role, isAdmin } = context.caller;
  return { familyId, memberId, role, isAdmin };
}

/** An entry as the contract has it: a field the entry lacks is left out, not null. */
function pointsEntryBody(entry: PointsEntry): PointsEntryBody {
  return {
    id: entry.id,
    memberId: entry.memberId,
    kind: entry.kind,
    amount: entry.amount,
    ...(entry.reason === null ? {} : { reason: entry.reason }),
    ...(entry.taskId === null ? {} : { taskId: entry.taskId }),
    ...(entry.taskTitle === null ? {} : { taskTitle: entry.taskTitle }),
    ...(entry.purchaseId === null ? {} : { purchaseId: entry.purchaseId }),
    ...(entry.rewardName === null ? {} : { rewardName: entry.rewardName }),
    byMemberId: entry.byMemberId,
    createdAt: entry.createdAt.toISOString(),
  };
}

function rewardBody(reward: Reward): RewardBody {
  return {
    id: reward.id,
    name: reward.name,
    description: reward.description,
    cost: reward.cost,
    ...(reward.emoji === null ? {} : { emoji: reward.emoji }),
    active: reward.active,
    createdBy: reward.createdBy,
    createdAt: reward.createdAt.toISOString(),
  };
}

/** A purchase as the contract has it: a field the purchase lacks is left out, not null. */
function purchaseBody(purchase: Purchase): PurchaseBody {
  return {
    id: purchase.id,
    ...(purchase.rewardId === null ? {} : { rewardId: purchase.rewardId }),
    rewardName: purchase.rewardName,
    ...(purchase.rewardEmoji === null ? {} : { rewardEmoji: purchase.rewardEmoji }),
    points: purchase.points,
    memberId: purchase.memberId,
    status: purchase.status,
    boughtAt: purchase.boughtAt.toISOString(),
    ...(purchase.decision === null
      ? {}
      : { decidedBy: purchase.decision.by, decidedAt: purchase.decision.at.toISOString() }),
  };
}
