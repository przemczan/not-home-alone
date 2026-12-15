import {
  problemTypes,
  tasksRoutes,
  taskViews,
  type ChangeTask,
  type CreateTask,
  type DeleteScope,
  type NextTaskOutcome,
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
import { invalidatePoints } from "./rewards.ts";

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

/** A task's comments, oldest first. */
export function taskCommentsQueryKey(taskId: string) {
  return ["tasks", "comments", taskId] as const;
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

function invalidateLists(queryClient: QueryClient) {
  return Promise.all(
    taskListsQueryKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
  );
}
