import {
  problemTypes,
  REWARDS_MODULE_KEY,
  rewardsRoutes,
  type ChangeReward,
  type CreateReward,
  type PointsAdjustment,
  type PurchaseStatus,
} from "@nothomealone/contracts";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { ApiProblem, callRoute } from "./client.ts";

/**
 * Every query of points: the totals and each member's history. Every query of rewards starts with
 * the module's key, so the live-updates provider refetches them all when the module is switched or
 * the member's permission on it changes.
 */
export const pointsQueryKey = [REWARDS_MODULE_KEY, "points"] as const;

/** The points totals the member sees: their own, or a Parent's every member's. */
export const pointsTotalsQueryKey = [...pointsQueryKey, "totals"] as const;

/** A member's points history. */
export function pointsHistoryQueryKey(memberId: string) {
  return [...pointsQueryKey, "history", memberId] as const;
}

/** The family's rewards: the active ones, and a Parent's switched-off ones too. */
export const rewardsQueryKey = [REWARDS_MODULE_KEY, "rewards"] as const;

/** Every query of purchases: all of them, and those of one status. */
export const purchasesQueryKey = [REWARDS_MODULE_KEY, "purchases"] as const;

/** The purchases the member sees, of one status or every one. */
export function purchasesListQueryKey(status: PurchaseStatus | undefined) {
  return [...purchasesQueryKey, status ?? "every"] as const;
}

/** The points totals: a Child's own, a Parent's every member's who isn't removed. */
export function usePointsTotals() {
  return useQuery({
    queryKey: pointsTotalsQueryKey,
    queryFn: () => callRoute(rewardsRoutes.listPointsTotals),
  });
}

/** A member's points entries, newest first, a page at a time. */
export function usePointsHistory(memberId: string) {
  return useInfiniteQuery({
    queryKey: pointsHistoryQueryKey(memberId),
    queryFn: ({ pageParam }) =>
      callRoute(rewardsRoutes.getPointsHistory, {
        params: { memberId },
        query: pageParam === null ? {} : { cursor: pageParam },
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
}

/** Adds points to a member's total, or takes them away, by hand with a reason. */
export function useAdjustPoints(memberId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (adjustment: PointsAdjustment) =>
      callRoute(rewardsRoutes.adjustPoints, { params: { memberId }, body: adjustment }),
    onSuccess: () => invalidatePoints(queryClient),
  });
}

/** The rewards, by name: the active ones, and for a Parent the switched-off ones too. */
export function useRewards() {
  return useQuery({
    queryKey: rewardsQueryKey,
    queryFn: () => callRoute(rewardsRoutes.listRewards),
  });
}

/** Makes a reward, active: a Parent's alone. */
export function useCreateReward() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reward: CreateReward) => callRoute(rewardsRoutes.createReward, { body: reward }),
    onSuccess: () => invalidateRewards(queryClient),
  });
}

/** Changes a reward, or switches it off or on with `active`: a Parent's alone. */
export function useChangeReward(rewardId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: ChangeReward) =>
      callRoute(rewardsRoutes.changeReward, { params: { rewardId }, body: change }),
    onSuccess: () => invalidateRewards(queryClient),
  });
}

/** Deletes a reward; its purchases stay. A Parent's alone. */
export function useDeleteReward(rewardId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => callRoute(rewardsRoutes.deleteReward, { params: { rewardId } }),
    onSuccess: () => invalidateRewards(queryClient),
  });
}

/**
 * Buys a reward: its cost comes off the member's total at once. A reward switched off meanwhile,
 * or a total that fell below its cost, refetches the rewards and the points beside the error.
 */
export function useBuyReward(rewardId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => callRoute(rewardsRoutes.buyReward, { params: { rewardId } }),
    onSuccess: () => Promise.all([invalidatePurchases(queryClient), invalidatePoints(queryClient)]),
    onError: (error) => {
      if (
        !(error instanceof ApiProblem) ||
        (error.problem.type !== problemTypes.notEnoughPoints &&
          error.problem.type !== problemTypes.rewardSwitchedOff)
      ) {
        return undefined;
      }
      return Promise.all([invalidateRewards(queryClient), invalidatePoints(queryClient)]);
    },
  });
}

/** The purchases, newest first: a Child's own, a Parent's everyone's; of one status, or all. */
export function usePurchases(status?: PurchaseStatus) {
  return useQuery({
    queryKey: purchasesListQueryKey(status),
    queryFn: () =>
      callRoute(rewardsRoutes.listPurchases, { query: status === undefined ? {} : { status } }),
  });
}

/** What a Parent decides of a waiting purchase. */
export interface PurchaseDecision {
  readonly purchaseId: string;
  readonly decision: Exclude<PurchaseStatus, "waiting">;
}

/**
 * Marks a waiting purchase given, or turns it down and gives its points back: a Parent's alone.
 * One already decided by another Parent refetches the purchases, so it shows as it is now.
 */
export function useDecidePurchase() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ purchaseId, decision }: PurchaseDecision) =>
      callRoute(
        decision === "given" ? rewardsRoutes.givePurchase : rewardsRoutes.turnDownPurchase,
        { params: { purchaseId } },
      ),
    onSuccess: () => Promise.all([invalidatePurchases(queryClient), invalidatePoints(queryClient)]),
    onError: (error) => {
      if (
        !(error instanceof ApiProblem) ||
        error.problem.type !== problemTypes.purchaseAlreadyDecided
      ) {
        return undefined;
      }
      return Promise.all([invalidatePurchases(queryClient), invalidatePoints(queryClient)]);
    },
  });
}

/** Refetches every points query: a task marked done, approved or undone may change the totals. */
export function invalidatePoints(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: pointsQueryKey });
}

function invalidateRewards(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: rewardsQueryKey });
}

function invalidatePurchases(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: purchasesQueryKey });
}
