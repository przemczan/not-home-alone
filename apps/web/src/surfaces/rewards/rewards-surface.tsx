import {
  pointsChangedEvent,
  purchaseChangedEvent,
  rewardChangedEvent,
  REWARDS_MODULE_KEY,
  type LiveEvent,
} from "@nothomealone/contracts";
import type { QueryKey } from "@tanstack/react-query";
import { createRoute } from "@tanstack/react-router";
import {
  pointsHistoryQueryKey,
  pointsQueryKey,
  pointsTotalsQueryKey,
  purchasesQueryKey,
  rewardsQueryKey,
} from "../../api/rewards.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { PointsPage } from "./points-page.tsx";
import { RewardsPage } from "./rewards-page.tsx";

/**
 * A member's points changed: the totals, and that member's history. A malformed event refetches
 * every points query rather than a made-up key.
 */
function pointsQueries(event: LiveEvent): readonly QueryKey[] {
  const parsed = pointsChangedEvent.schema.safeParse(event);
  return parsed.success
    ? [pointsTotalsQueryKey, pointsHistoryQueryKey(parsed.data.memberId)]
    : [pointsQueryKey];
}

/** A reward was made, changed or deleted: the rewards. */
function rewardQueries(): readonly QueryKey[] {
  return [rewardsQueryKey];
}

/**
 * A purchase was made, given or turned down: every list of purchases. The points' own event
 * refetches the totals and history its points changed.
 */
function purchaseQueries(): readonly QueryKey[] {
  return [purchasesQueryKey];
}

/** Rewards: the rewards and purchases at `/rewards`, the points at `/rewards/points`. */
export const rewardsSurface: WebSurface = {
  key: REWARDS_MODULE_KEY,
  navLabelKey: `${REWARDS_MODULE_KEY}:name`,
  summaryKey: `${REWARDS_MODULE_KEY}:summary`,
  navIcon: "gift",
  routes: (parent) => [
    createRoute({ getParentRoute: () => parent, path: "/", component: RewardsPage }),
    createRoute({ getParentRoute: () => parent, path: "points", component: PointsPage }),
  ],
  liveQueries: {
    [pointsChangedEvent.type]: pointsQueries,
    [rewardChangedEvent.type]: rewardQueries,
    [purchaseChangedEvent.type]: purchaseQueries,
  },
};
