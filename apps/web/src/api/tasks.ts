import {
  problemTypes,
  tasksRoutes,
  taskViews,
  type ChangeReward,
  type ChangeTask,
  type CreateReward,
  type CreateTask,
  type DeleteScope,
  type NextTaskOutcome,
  type PointsAdjustment,
  type PurchaseStatus,
  type Task,
  type TaskReminderSetting,
  type TaskView,
} from "@nothomealone/contracts";
import {
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { ApiProblem, callRoute } from "./client.ts";

/**
 * Every query of tasks starts with the module's key, so the live-updates provider refetches them
 * all when the module is switched or the member's permission on it changes.
 */
export function tasksQueryKey(view: TaskView) {
  return ["tasks", view] as const;
}

/** The three views' queries: a change to any task may move it in, out of or within each. */
export const taskListsQueryKeys = taskViews.map(tasksQueryKey);

/** One task with its checklist. */
export function taskQueryKey(taskId: string) {
  return ["tasks", taskId] as const;
}

/** The members a task may be given to. */
export const taskAssigneesQueryKey = ["tasks", "assignees"] as const;

/** Every query of points: the totals and each member's history. */
export const pointsQueryKey = ["tasks", "points"] as const;

/** The points totals the member sees: their own, or a Parent's every member's. */
export const pointsTotalsQueryKey = [...pointsQueryKey, "totals"] as const;

/** A member's points history. */
export function pointsHistoryQueryKey(memberId: string) {
  return [...pointsQueryKey, "history", memberId] as const;
}

/** A task's comments, oldest first. */
export function taskCommentsQueryKey(taskId: string) {
  return ["tasks", "comments", taskId] as const;
}

/** The family's rewards: the active ones, and a Parent's switched-off ones too. */
export const rewardsQueryKey = ["tasks", "rewards"] as const;

/** Every query of purchases: all of them, and those of one status. */
export const purchasesQueryKey = ["tasks", "purchases"] as const;

/** The purchases the member sees, of one status or every one. */
export function purchasesListQueryKey(status: PurchaseStatus | undefined) {
  return [...purchasesQueryKey, status ?? "every"] as const;
}

/** The open tasks of My tasks or All, in the server's order; neither view is paged. */
export function useTasks(view: Exclude<TaskView, "completed">) {
  return useQuery({
    queryKey: tasksQueryKey(view),
    queryFn: () => callRoute(tasksRoutes.listTasks, { query: { view } }),
  });
}

/** The done tasks, newest done first, a page at a time. */
export function useCompletedTasks() {
  return useInfiniteQuery({
    queryKey: tasksQueryKey("completed"),
    queryFn: ({ pageParam }) =>
      callRoute(tasksRoutes.listTasks, {
        query:
          pageParam === null ? { view: "completed" } : { view: "completed", cursor: pageParam },
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
}

/** A task; another member's private task, or a deleted one, is `not-found`. */
export function taskQuery(taskId: string) {
  return queryOptions({
    queryKey: taskQueryKey(taskId),
    queryFn: () => callRoute(tasksRoutes.getTask, { params: { taskId } }),
  });
}

export function useTask(taskId: string) {
  return useQuery(taskQuery(taskId));
}

/** The members a task may be given to, by display name. */
export function useTaskAssignees() {
  return useQuery({
    queryKey: taskAssigneesQueryKey,
    queryFn: () => callRoute(tasksRoutes.listTaskAssignees),
  });
}

/** Makes a task. The views are refetched rather than patched, so the server's order holds. */
export function useCreateTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (task: CreateTask) => callRoute(tasksRoutes.createTask, { body: task }),
    onSuccess: (task) => rememberTask(queryClient, task),
  });
}

/** Changes a task, or gives it by changing `assigneeId`; its place in the views may change too. */
export function useChangeTask(taskId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: ChangeTask) =>
      callRoute(tasksRoutes.changeTask, { params: { taskId }, body: change }),
    onSuccess: (task) => rememberTask(queryClient, task),
  });
}

/**
 * Deletes a task, or with `series` its whole series: it leaves the views, and its own query is
 * dropped rather than refetched.
 */
export function useDeleteTask(taskId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (scope: DeleteScope) =>
      callRoute(tasksRoutes.deleteTask, { params: { taskId }, query: { scope } }),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: taskQueryKey(taskId), exact: true });
      return invalidateLists(queryClient);
    },
  });
}

/** Shares the caller's private task with the family. */
export function useShareTask(taskId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => callRoute(tasksRoutes.shareTask, { params: { taskId } }),
    onSuccess: (task) => rememberTask(queryClient, task),
  });
}

/** What marking a task done, or undoing it, did to the next copy of a recurring task. */
export type DoneOutcome =
  | { readonly done: true; readonly task: Task; readonly nextTaskId: string | null }
  | { readonly done: false; readonly task: Task; readonly nextTask: NextTaskOutcome };

/** Marks a task done, or opens it again with `done` false; it moves between the views. */
export function useMarkTaskDone(taskId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (done: boolean): Promise<DoneOutcome> => {
      if (done) {
        const { nextTaskId, ...task } = await callRoute(tasksRoutes.markTaskDone, {
          params: { taskId },
        });
        return { done, task, nextTaskId };
      }
      const { nextTask, ...task } = await callRoute(tasksRoutes.undoTaskDone, {
        params: { taskId },
      });
      return { done, task, nextTask };
    },
    onSuccess: ({ task }) =>
      // Marking done may add the task's points at once, and an undo may take them back.
      Promise.all([rememberTask(queryClient, task), invalidatePoints(queryClient)]),
    onError: (error) => refetchChangedTask(queryClient, taskId, error),
  });
}

/** Approves a task waiting for approval: it is done, and its points are added. */
export function useApproveTask(taskId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => callRoute(tasksRoutes.approveTask, { params: { taskId } }),
    onSuccess: (task) =>
      Promise.all([rememberTask(queryClient, task), invalidatePoints(queryClient)]),
    onError: (error) => refetchChangedTask(queryClient, taskId, error),
  });
}

/** Sends a task waiting for approval back, open again, with the reason. */
export function useSendBackTask(taskId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reason: string) =>
      callRoute(tasksRoutes.sendBackTask, { params: { taskId }, body: { reason } }),
    onSuccess: (task) => rememberTask(queryClient, task),
    onError: (error) => refetchChangedTask(queryClient, taskId, error),
  });
}

/** The points totals: a Child's own, a Parent's every member's who isn't removed. */
export function usePointsTotals() {
  return useQuery({
    queryKey: pointsTotalsQueryKey,
    queryFn: () => callRoute(tasksRoutes.listPointsTotals),
  });
}

/** A member's points entries, newest first, a page at a time. */
export function usePointsHistory(memberId: string) {
  return useInfiniteQuery({
    queryKey: pointsHistoryQueryKey(memberId),
    queryFn: ({ pageParam }) =>
      callRoute(tasksRoutes.getPointsHistory, {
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
      callRoute(tasksRoutes.adjustPoints, { params: { memberId }, body: adjustment }),
    onSuccess: () => invalidatePoints(queryClient),
  });
}

/** The rewards, by name: the active ones, and for a Parent the switched-off ones too. */
export function useRewards() {
  return useQuery({
    queryKey: rewardsQueryKey,
    queryFn: () => callRoute(tasksRoutes.listRewards),
  });
}

/** Makes a reward, active: a Parent's alone. */
export function useCreateReward() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reward: CreateReward) => callRoute(tasksRoutes.createReward, { body: reward }),
    onSuccess: () => invalidateRewards(queryClient),
  });
}

/** Changes a reward, or switches it off or on with `active`: a Parent's alone. */
export function useChangeReward(rewardId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: ChangeReward) =>
      callRoute(tasksRoutes.changeReward, { params: { rewardId }, body: change }),
    onSuccess: () => invalidateRewards(queryClient),
  });
}

/** Deletes a reward; its purchases stay. A Parent's alone. */
export function useDeleteReward(rewardId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => callRoute(tasksRoutes.deleteReward, { params: { rewardId } }),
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
    mutationFn: () => callRoute(tasksRoutes.buyReward, { params: { rewardId } }),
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
      callRoute(tasksRoutes.listPurchases, { query: status === undefined ? {} : { status } }),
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
      callRoute(decision === "given" ? tasksRoutes.givePurchase : tasksRoutes.turnDownPurchase, {
        params: { purchaseId },
      }),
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

/** A task's comments, oldest first, all at once; another's private task is `not-found`. */
export function useTaskComments(taskId: string) {
  return useQuery({
    queryKey: taskCommentsQueryKey(taskId),
    queryFn: () => callRoute(tasksRoutes.listTaskComments, { params: { taskId } }),
  });
}

/** Adds a comment, its mentions written as tokens in `body` (`serializeCommentBody`). */
export function useAddTaskComment(taskId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: string) =>
      callRoute(tasksRoutes.addTaskComment, { params: { taskId }, body: { body } }),
    onSuccess: () => invalidateComments(queryClient, taskId),
  });
}

/** Deletes a comment: its author's, a Parent's or an admin's. */
export function useDeleteTaskComment(taskId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (commentId: string) =>
      callRoute(tasksRoutes.deleteTaskComment, { params: { taskId, commentId } }),
    // A comment deleted meanwhile by someone else is gone either way: the list shows it so.
    onSettled: () => invalidateComments(queryClient, taskId),
  });
}

/** The member's own reminder setting for the tasks given to them. */
export const taskReminderSettingQueryKey = ["tasks", "reminder-setting"] as const;

/** The member's reminder setting: the defaults, 08:00 and 1 hour, until they change it. */
export function useTaskReminderSetting() {
  return useQuery({
    queryKey: taskReminderSettingQueryKey,
    queryFn: () => callRoute(tasksRoutes.getTaskReminderSetting),
  });
}

/** Saves the member's reminder setting; the server re-times the reminders of their open tasks. */
export function useSetTaskReminderSetting() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (setting: TaskReminderSetting) =>
      callRoute(tasksRoutes.setTaskReminderSetting, { body: setting }),
    onSuccess: (setting) => {
      queryClient.setQueryData(taskReminderSettingQueryKey, setting);
    },
  });
}

export interface StepTick {
  readonly stepId: string;
  /** True to tick the step, false to untick it. */
  readonly ticked: boolean;
}

/** Ticks or unticks a step of a task's checklist; the views show how many steps are ticked. */
export function useTickChecklistStep(taskId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ stepId, ticked }: StepTick) =>
      callRoute(ticked ? tasksRoutes.tickChecklistStep : tasksRoutes.untickChecklistStep, {
        params: { taskId, stepId },
      }),
    onSuccess: (task) => rememberTask(queryClient, task),
  });
}

/** Keeps the task as the server answered it, and refetches the views it shows in. */
function rememberTask(queryClient: QueryClient, task: Task) {
  queryClient.setQueryData(taskQueryKey(task.id), task);
  return invalidateLists(queryClient);
}

/**
 * A task that changed meanwhile, approved, sent back or undone by someone else, is refetched with
 * the views, so the screen shows it as it is now beside the error.
 */
function refetchChangedTask(queryClient: QueryClient, taskId: string, error: Error) {
  if (!(error instanceof ApiProblem) || error.problem.type !== problemTypes.taskStateChanged) {
    return undefined;
  }
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: taskQueryKey(taskId), exact: true }),
    invalidateLists(queryClient),
  ]);
}

function invalidateComments(queryClient: QueryClient, taskId: string) {
  return queryClient.invalidateQueries({ queryKey: taskCommentsQueryKey(taskId), exact: true });
}

function invalidateRewards(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: rewardsQueryKey });
}

function invalidatePurchases(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: purchasesQueryKey });
}

function invalidatePoints(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: pointsQueryKey });
}

function invalidateLists(queryClient: QueryClient) {
  return Promise.all(
    taskListsQueryKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
  );
}
